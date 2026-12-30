import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { contrastRatio } from "./looks/controls";
import { BUILT_IN_LOOKS } from "./looks/builtin";
import { parseRules } from "./test/cssRules";

// The shared layout pieces of 0.8.0 (card W26): the rules are there, and the few facts they rest on hold.
// The pieces are measured in the built app by tests/layout-pieces.spec.ts.

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** A selector list at its own commas, not the ones inside :is() or :has(). */
function selectorList(text: string): string[] {
  const out = [""];
  let depth = 0;
  for (const ch of text) {
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    if (ch === "," && depth === 0) out.push("");
    else out[out.length - 1] += ch;
  }
  return out.map((selector) => selector.trim());
}

const flat = (text: string) => text.trim().replace(/\s+/g, " ");
const rules = (text: string) =>
  parseRules(text).map((r) => ({ selectors: selectorList(flat(r.selector)), atRules: r.atRules.map(flat), body: flat(r.body) }));

const layout = read("src/components/layout.css");
const styles = read("src/styles.css");

const PIECES = [
  ".columns-host", ".columns-host:has(> .pane-split)", ".columns-2", ".columns-2 > *",
  ".panel-body", ".panel-body > *", ".fold-row.fold-row", ".fold-row > .fold-title",
  ".field-row", ".field-row > :first-child", '.field-row > input:first-child:not([type="checkbox"])', ".field-row > :last-child", ".field-row > .row-trail", ".field-list",
  ".tick-row", ".tick-row > .tick-label", ".tick-inset > .tick-row", ".tick-inset > * > .tick-row",
  ".contents-line", ".contents-line button", ".leader",
  ".pane-split", ".pane-split > *", ".pane-split > :first-child", '.pane-split[data-rail="off"] > :first-child',
  ".fill-box", ".offscreen", ".out-of-flow", ".quiet-note",
  ".dialog-head", ".dialog-head > h2", ".dialog-aside", ".dialog-aside > *",
  ".dialog.dialog-grand", ".dialog.dialog-preview", ".modal-backdrop.is-pinned",
  ".choice-list", ".choice-row", ".choice-text", ".choice-actions",
  ".editor-viewport.page-slide", ".page-slide.is-paged .ruler-strip", ".work-column",
  "textarea.text-box", ".spy-rail", ".spy-rail[data-full]", ".rail-box .spy-rail[data-full]", ".flush",
];

/** Every `@container` length in the text, as written: ["992px", ...]. */
const containerLengths = (text: string) =>
  [...text.matchAll(/@container[^{]*\(\s*min-width:\s*([^)\s]+)\s*\)/g)].map((m) => m[1]);

/** The token's value inside one rule of styles.css (the first rule with exactly that selector that sets it). */
function token(selector: string, name: string): string {
  for (const rule of rules(styles)) {
    if (!rule.selectors.includes(selector)) continue;
    const found = new RegExp(`(?:^|;)\\s*${name}:\\s*([^;]+)`).exec(rule.body);
    if (found) return found[1].trim();
  }
  throw new Error(`${selector} sets no ${name}`);
}

/** `#rrggbbaa` laid over `#rrggbb`. */
function over(highlight: string, page: string): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const alpha = channel(highlight, 3) / 255;
  return "#" + [0, 1, 2].map((i) => Math.round(alpha * channel(highlight, i) + (1 - alpha) * channel(page, i)).toString(16).padStart(2, "0")).join("");
}

type Sheet = { name: string; dark: boolean; page: string; text: string };

/** Every page a highlight can lie on: the default in both modes, each built-in look, and the white page in dark. */
function sheets(): Sheet[] {
  const out: Sheet[] = [
    { name: "default light", dark: false, page: token(":root", "--paper"), text: token(":root", "--text") },
    { name: "default dark", dark: true, page: token(':root[data-theme="dark"]', "--paper"), text: token(':root[data-theme="dark"]', "--text") },
    // "Keep the page white in dark mode" (src/looks/controls.ts).
    { name: "white page in dark", dark: true, page: "#ffffff", text: "#1d1d1f" },
  ];
  for (const look of BUILT_IN_LOOKS) {
    for (const [tokens, dark] of [[look.tokens, false], [look.darkTokens ?? {}, true]] as const) {
      if (tokens["--page"] && tokens["--text"]) out.push({ name: `${look.id}${dark ? " night" : ""}`, dark, page: tokens["--page"], text: tokens["--text"] });
    }
  }
  return out;
}

/** The sheets on which a highlight leaves the text under 4.5 to 1. */
function unreadable(colour: (dark: boolean) => string): string[] {
  return sheets()
    .map((s) => ({ ...s, ratio: contrastRatio(s.text, over(colour(s.dark), s.page)) }))
    .filter((s) => s.ratio < 4.5)
    .map((s) => `${s.name}: ${s.ratio.toFixed(2)}`);
}

describe("shared layout pieces", () => {
  it("has a rule for every piece", () => {
    const all = rules(layout).flatMap((r) => r.selectors);
    expect(PIECES.filter((selector) => !all.includes(selector))).toEqual([]);
  });

  it("splits into two columns at the one threshold, two of 480 and one --space-6", () => {
    const wanted = `${2 * 480 + parseInt(token(":root", "--space-6"), 10)}px`;
    expect(containerLengths(layout)).toEqual([wanted, wanted]);
  });

  it("gives the panel body and the full rail the quiet scroll bar, in both lists", () => {
    const quiet = rules(read("src/components/scroll-fade.css")).filter((r) => r.selectors.some((s) => s.startsWith(":is(")));
    expect(quiet).toHaveLength(2);
    for (const rule of quiet) {
      const list = rule.selectors.join(",");
      expect(list).toContain(".panel-body,");
      expect(list).toContain(".spy-rail[data-full],");
    }
  });

  it("moves the page on screen only, and declares no --page-inset", () => {
    const page = rules(layout).filter((r) => r.selectors.some((s) => s.includes(".page-slide")));
    expect(page).toHaveLength(2);
    for (const rule of page) expect(rule.atRules).toEqual(["@media screen"]);
    expect(layout).not.toMatch(/--page-inset\s*:/);
  });

  it("keeps the text readable under both highlight colours, on every built-in page", () => {
    for (const name of ["--comment-hl", "--comment-hl-selected"]) {
      expect(unreadable((dark) => token(dark ? ':root[data-theme="dark"]' : ":root", name)), name).toEqual([]);
    }
    // Shown able to fail: the stronger dark yellow that was drawn first.
    expect(unreadable((dark) => (dark ? "#ffd60a73" : "#ffd60a8c"))).not.toEqual([]);
  });
});
