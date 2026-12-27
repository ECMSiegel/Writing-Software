import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { filesUnder, parseRules } from "./test/cssRules";

// UI wave 4 H4: the hover/focus emphasis lives in ONE rule (src/styles.css, "Text-control emphasis").
// This scan fails when another rule starts to set hover weight, a hover scale or a text stroke.

const ALL = filesUnder(".css").flatMap((file) => parseRules(readFileSync(join(process.cwd(), file), "utf8")).map((r) => ({ file, ...r })));
const has = (body: string, prop: string) => new RegExp(`(^|[;\\s])${prop.replace(/[-]/g, "\\-")}\\s*:`).test(body);
const INTERACTIVE = /:hover|:focus-visible|\[data-highlighted\]|\.is-highlighted/;

// State rules (aria-pressed, .selected, .is-current, .active) have no :hover/:focus-visible in their
// selector so they never show here.

describe("hover emphasis consistency", () => {
  it("(a) exactly one rule sets the faux bold and --emph-s together, and it is in styles.css", () => {
    const hits = ALL.filter((r) => /--emph-s\s*:/.test(r.body) && /text-shadow\s*:\s*var\(--emph-bold\)\s+0\s+0\s+currentColor/.test(r.body));
    expect(hits.map((r) => r.file)).toEqual(["src/styles.css"]);
    expect(hits[0].selector).toMatch(/:hover/);
  });

  it("(b) no other hover/focus rule sets font-weight", () => {
    const bad = ALL.filter((r) => INTERACTIVE.test(r.selector) && has(r.body, "font-weight"));
    expect(bad.map((r) => `${r.file}: ${r.selector}`)).toEqual([]);
  });

  it("(c) no other rule sets a hover/focus scale or a text stroke", () => {
    // .spy-line is the one allowed hover transform: its own scaleX line (scrollspy.css), not text emphasis.
    const sharedTransform = ALL.filter(
      (r) => r.file === "src/styles.css" && r.selector.includes(":is(button") && r.selector.includes(".emph-row .emph-label") && /transform\s*:[^;]*scale[XYZ3d]*\(/.test(r.body),
    );
    expect(sharedTransform).toHaveLength(1);
    const scale = ALL.filter(
      (r) => INTERACTIVE.test(r.selector) && /transform\s*:[^;]*scale[XYZ3d]*\(/.test(r.body) && !r.selector.includes(".spy-line") && !sharedTransform.includes(r),
    );
    // Narrow exception (owner-requested 25 percent icon grow, PLAN B3): only the icon-magnify.css rule that
    // scales the direct svg/span child of a standalone icon button. Never the button itself, never another file.
    const iconGrow = scale.filter(
      (r) => r.file === "src/components/icon-magnify.css" && /\)\s*>\s*:is\(svg, span\)$/.test(r.selector) && /^\s*transform\s*:\s*scale\(1\.25\)\s*;?\s*$/.test(r.body),
    );
    expect(iconGrow).toHaveLength(1);
    expect(scale.filter((r) => !iconGrow.includes(r)).map((r) => `${r.file}: ${r.selector}`)).toEqual([]);
    // --emph-s and its non-zero stroke belong to the same single shared rule.
    const emphS = ALL.filter((r) => /(^|[;\s])--emph-s\s*:/.test(r.body));
    expect(emphS).toHaveLength(1);
    expect(emphS[0].file).toBe("src/styles.css");
    const emphBold = ALL.filter((r) => /text-shadow\s*:\s*var\(--emph-bold\)/.test(r.body));
    expect(emphBold).toHaveLength(1);
    expect(emphBold[0]).toBe(emphS[0]);
    // -webkit-text-stroke is banned outright (macOS WebKit paints it without font smoothing: blurry on 1x screens).
    const stroke = ALL.filter((r) => has(r.body, "-webkit-text-stroke") && !/-webkit-text-stroke\s*:\s*0\s*[;}]?\s*$/m.test(r.body));
    expect(stroke.map((r) => `${r.file}: ${r.selector}`)).toEqual([]);
    // No other rule sets a text-shadow except the reset to none.
    const shadow = ALL.filter((r) => has(r.body, "text-shadow") && r !== emphBold[0] && !/text-shadow\s*:\s*none\s*;?\s*$/m.test(r.body));
    expect(shadow.map((r) => `${r.file}: ${r.selector}`)).toEqual([]);
  });

  it("(c2) the document is excluded: links inside the editor, a saved version and preview are never emphasised", () => {
    const css = readFileSync(join(process.cwd(), "src/styles.css"), "utf8");
    const heads = css.match(/:is\(button, a\[href\][^{]*\{/g) ?? [];
    const withExclusions = heads.filter((h) => h.includes(":not(:is("));
    expect(withExclusions.length).toBeGreaterThanOrEqual(2);
    for (const h of withExclusions) for (const sel of [".ProseMirror a", ".writing-surface a", ".manuscript-read a"]) expect(h).toContain(sel);
  });

  it("(c3) labels are emphasised only around checkboxes and radios, with a keyboard path", () => {
    const css = readFileSync(join(process.cwd(), "src/styles.css"), "utf8");
    for (const h of css.match(/:is\(button, a\[href\][^{]*\{/g) ?? []) expect(h).not.toContain("label:has(input)");
    expect(css).toContain("label:has(> input:focus-visible)");
  });

  it("(d) the faux bold is a 0.3px text-shadow, the scale token is 1", () => {
    const root = ALL.find((r) => r.file === "src/styles.css" && r.selector === ":root")!;
    expect(root.body).toMatch(/--emph-bold:\s*0\.3px/);
    expect(root.body).toMatch(/--emph-scale:\s*1\s*;/);
  });

  it("(e) Reduce Motion never unsets the faux bold", () => {
    const css = readFileSync(join(process.cwd(), "src/styles.css"), "utf8");
    const reduced = css.match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}\n/g) ?? [];
    for (const b of reduced) expect(b).not.toMatch(/text-shadow|--emph-bold/);
  });
});
