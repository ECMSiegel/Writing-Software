import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { declarations, filesUnder, parseRules } from "./test/cssRules";
import { DOCUMENT_SELECTORS } from "./test/documentSelectors";

// Layout primitives guard (plan T0, docs/agent-work/2026-11-12-layout-primitives/PLAN.md).
// (a) Per-file budget of hand-written spacing: declarations of margin*, padding*, gap, row-gap,
//     column-gap, height or min-height whose value is not zero. Any value counts (tokens, var(),
//     calc(), auto, %): the primitives in src/components/layout.css are meant to own spacing.
//     Rules whose selector names document typography, and everything inside @media print, are
//     skipped. The count must EQUAL the budget: above fails, below fails with "lower the budget".
// (b) Any z-index of 10 or more must be a var(--layer-*) token.
// (c) layout.css takes every size from tokens: no raw px except 0px, 1px hairlines, and the
//     16px divider length in .bar-divider.
// (d) Every var(--name) in layout.css is declared in a stylesheet under src, or is a value that a
//     script or a card sets on the element itself (MEASURED).
// (e) No style attribute types a spacing, a height or a place: those are written in CSS, or worked
//     out from a measurement.

const ROOT = process.cwd();
const BUDGET_FILE = "src/layoutBudget.json";
const LAYOUT = "src/components/layout.css";
const NOT_BUDGETED = [LAYOUT, "src/editor/side-ruler.css"];

/** Set on the element that uses them, by script or by a card; no stylesheet declares them. */
const MEASURED = [
  "--work-column-width",
  "--measured-top",
  "--measured-left",
  "--measured-width",
  "--measured-height",
  "--page-pad-start",
  "--page-pad-end",
  "--page-inset",
  "--measured-shift",
  "--depth",
  "--value-width",
];

/** The names layout.css uses that nothing declares and MEASURED does not list. */
function unknownNames(layout: string, sheets: string[]): string[] {
  const clean = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "");
  const declared = new Set(MEASURED);
  for (const sheet of sheets) {
    for (const m of clean(sheet).matchAll(/(?<=[{;]\s*)(--[\w-]+)\s*:|@property\s+(--[\w-]+)/g)) declared.add(m[1] ?? m[2]);
  }
  const used = [...clean(layout).matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]);
  return [...new Set(used)].filter((name) => !declared.has(name)).sort();
}

const PLACED = /^(?:(?:margin|padding|inset)(?:[A-Z]\w*)?|gap|rowGap|columnGap|height|minHeight|top|left|right|bottom)$/;

/** A number or a string written right there, also one inside `${}`, and either side of a choice. */
function typed(node: ts.Expression): boolean {
  if (ts.isNumericLiteral(node) || ts.isStringLiteralLike(node)) return true;
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) return typed(node.expression);
  if (ts.isPrefixUnaryExpression(node)) return typed(node.operand);
  if (ts.isBinaryExpression(node)) return typed(node.left) && typed(node.right);
  if (ts.isConditionalExpression(node)) return typed(node.whenTrue) || typed(node.whenFalse);
  // A template with a measurement anywhere in it passes, so inside `${}` both sides of a choice must be typed.
  if (ts.isTemplateExpression(node)) {
    return node.templateSpans.every(({ expression }) =>
      ts.isConditionalExpression(expression) ? typed(expression.whenTrue) && typed(expression.whenFalse) : typed(expression),
    );
  }
  return false;
}

/** Every typed spacing, height or place in the style attributes of one .tsx file, as "name: value". */
function typedStyles(source: string): string[] {
  const out: string[] = [];
  // The objects that can become the style: the expression, its choices, and what they spread.
  const styleObject = (node: ts.Expression) => {
    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) styleObject(node.expression);
    else if (ts.isConditionalExpression(node)) [node.whenTrue, node.whenFalse].forEach(styleObject);
    else if (ts.isBinaryExpression(node)) [node.left, node.right].forEach(styleObject);
    else if (ts.isObjectLiteralExpression(node)) {
      for (const property of node.properties) {
        if (ts.isSpreadAssignment(property)) styleObject(property.expression);
        else if (ts.isPropertyAssignment(property)) {
          const name = ts.isComputedPropertyName(property.name) ? "" : property.name.text;
          if (PLACED.test(name) && typed(property.initializer)) out.push(`${name}: ${property.initializer.getText()}`);
        }
      }
    }
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxAttribute(node) && node.name.getText() === "style" && node.initializer && ts.isJsxExpression(node.initializer) && node.initializer.expression) {
      styleObject(node.initializer.expression);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile("x.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  return out;
}

/** What was typed before the guard. This list only gets shorter. */
const KNOWN_INLINE = [
  "src/research/CslImportPreview.tsx gap: 8",
  "src/research/panel/AddSource.tsx gap: 8",
  "src/research/panel/AddSource.tsx marginTop: 8",
];

// The shared document selectors, plus the plan's page and ruler selectors.
const documentSelectors = [...DOCUMENT_SELECTORS, ".editor-paper", ".page-sheet", ".page-spacer", ".document-ruler", ".ruler-strip", ".footnote-area"];

const cssFiles = () => filesUnder(".css");

const SPACING_PROP = /^(margin(-.+)?|padding(-.+)?|gap|row-gap|column-gap|height|min-height|block-size|min-block-size)$/;
const isZero = (value: string) =>
  /^(?:[+-]?0(?:\.0+)?(?:px|em|rem|%)?\s*)+$/.test(value.replace(/!important/, "").trim());

function countSpacing(text: string, docSelectors: string[]): number {
  let count = 0;
  for (const rule of parseRules(text)) {
    if (rule.atRules.some((a) => /^@media\s+print\b/.test(a))) continue;
    if (rule.selector.startsWith("@")) continue;
    if (docSelectors.some((s) => rule.selector.includes(s))) continue;
    for (const d of declarations(rule.body)) {
      if (SPACING_PROP.test(d.prop) && !isZero(d.value)) count++;
    }
  }
  return count;
}

function currentCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const file of cssFiles()) {
    if (NOT_BUDGETED.includes(file)) continue;
    counts[file] = countSpacing(readFileSync(join(ROOT, file), "utf8"), documentSelectors);
  }
  return counts;
}

describe("layout primitives guard", () => {
  it("(a) hand-written spacing per CSS file equals src/layoutBudget.json", () => {
    const counts = currentCounts();
    const budgetPath = join(ROOT, BUDGET_FILE);
    const budget = JSON.parse(readFileSync(budgetPath, "utf8")) as Record<string, number>;
    const problems: string[] = [];
    for (const [file, n] of Object.entries(counts)) {
      if (!(file in budget)) problems.push(`${file}: ${n} spacing declarations, not in the budget (add it with ${n})`);
      else if (n > budget[file]) problems.push(`${file}: ${n} spacing declarations, budget ${budget[file]} -- use the layout primitives instead`);
      else if (n < budget[file]) problems.push(`${file}: ${n} spacing declarations, budget ${budget[file]} -- lower the budget to ${n}`);
    }
    for (const file of Object.keys(budget)) {
      if (!(file in counts)) problems.push(`${file}: in the budget but no longer a counted CSS file -- remove its line`);
    }
    expect(problems).toEqual([]);
  });

  it("(b) every z-index of 10 or more is a --layer-* token", () => {
    const bad: string[] = [];
    for (const file of cssFiles()) {
      for (const rule of parseRules(readFileSync(join(ROOT, file), "utf8"))) {
        for (const d of declarations(rule.body)) {
          if (d.prop !== "z-index") continue;
          if (/^var\(--layer-[a-z-]+\)$/.test(d.value)) continue;
          const n = Number(d.value);
          if (!Number.isFinite(n) || n >= 10) bad.push(`${file}: ${rule.selector} { z-index: ${d.value} }`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it("(c) layout.css takes sizes from tokens only", () => {
    const bad: string[] = [];
    for (const rule of parseRules(readFileSync(join(ROOT, LAYOUT), "utf8"))) {
      for (const d of declarations(rule.body)) {
        for (const m of d.value.matchAll(/(-?\d*\.?\d+)px/g)) {
          const px = Number(m[1]);
          if (px === 0 || px === 1) continue;
          if (px === 16 && rule.selector === ".bar-divider") continue;
          bad.push(`${rule.selector} { ${d.prop}: ${d.value} }`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it("(d) layout.css uses only names that are declared or measured", () => {
    const layout = readFileSync(join(ROOT, LAYOUT), "utf8");
    const sheets = cssFiles().map((file) => readFileSync(join(ROOT, file), "utf8"));
    expect(unknownNames(layout, sheets)).toEqual([]);
    // Shown able to fail: a step the scale does not have.
    expect(unknownNames(`${layout}\n.x { gap: var(--space-7); }`, sheets)).toEqual(["--space-7"]);
  });

  it("(e) no style attribute types a spacing, a height or a place", () => {
    const found = filesUnder(".tsx").flatMap((file) =>
      typedStyles(readFileSync(join(ROOT, file), "utf8")).map((what) => `${file} ${what}`),
    );
    expect(found.sort()).toEqual([...KNOWN_INLINE].sort());
  });

  it("(e) reads a typed value however it is written, and lets a measured one pass", () => {
    const one = (style: string) => typedStyles(`const a = <div style={{ ${style} }} />;`);
    for (const bad of ["height: 37", 'inset: "0 4px"', "marginTop: 8", "rowGap: 7", "top: `${3}px`", "paddingInline: -4", "left: open ? 3 : x"]) {
      expect(one(bad), bad).toHaveLength(1);
    }
    for (const good of ["height: rail.height", "top: anchor.bottom + 4", "left: `${percent}%`", "width: 112", '"--edge": "0px"', "height"]) {
      expect(one(good), good).toEqual([]);
    }
    expect(typedStyles('const a = <div style={{\n  ...(on ? { left: "50%" } : {}),\n  top: 1,\n}} />;')).toEqual(['left: "50%"', "top: 1"]);
  });
});
