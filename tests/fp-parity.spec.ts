import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { SURFACES, settle } from "./helpers/galleryStates";

// PARITY (final-polish plan, FP02): a before-and-after style check over every layout-gallery state,
// light and dark. Runs only with FP_PARITY=record or FP_PARITY=check.
//   record  writes node_modules/.cache/personal-word-beta/fp/parity/<state>-<scheme>.json
//   check   records again and fails with the first 50 differences (element, property, before, after)
// Records computed styles of every visible element (key = tag, class list and position among
// siblings, from body down), the first button / sidebar row / tab / menu row of each state while
// hovered and while keyboard-focused, and the page's stylesheets with whether their rules sit in a
// layer. Isolated browser storage only; nothing is written under docs/.

const MODE = process.env.FP_PARITY;
const DIR = path.resolve("node_modules/.cache/personal-word-beta/fp/parity");

const PROPS = [
  "display", "position", "top", "right", "bottom", "left", "width", "height",
  "min-width", "max-width", "min-height", "max-height",
  "margin-top", "margin-right", "margin-bottom", "margin-left",
  "padding-top", "padding-right", "padding-bottom", "padding-left",
  "row-gap", "column-gap",
  "border-top-width", "border-right-width", "border-bottom-width", "border-left-width",
  "border-top-style", "border-right-style", "border-bottom-style", "border-left-style",
  "border-top-color", "border-right-color", "border-bottom-color", "border-left-color",
  "border-radius", "color", "background-color", "font-family", "font-size", "font-weight",
  "line-height", "letter-spacing", "text-align", "text-shadow", "opacity", "overflow-x", "overflow-y",
  "z-index", "box-shadow", "transform", "outline-width", "flex-grow", "flex-shrink", "flex-basis",
  "align-items", "justify-content", "grid-template-columns",
];

// One entry per kind of element the hover and focus records look at.
const INTERACTIVE: [string, string][] = [
  ["button", "button"],
  ["sidebar-row", ".sidebar .entry-main"],
  ["tab", '[role="tab"]'],
  ["menu-row", '[role="menuitem"]'],
];

type Snapshot = {
  elements: Record<string, Record<string, string>>;
  sheets: string[];
};

/** Runs inside the page. Returns styles for every visible element, and the stylesheet list. */
function collect(props: string[]): Snapshot {
  const out: Record<string, Record<string, string>> = {};
  const read = (el: Element) => {
    const cs = getComputedStyle(el);
    const o: Record<string, string> = {};
    for (const p of props) o[p] = cs.getPropertyValue(p);
    return o;
  };
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
  };
  const walk = (el: Element, key: string) => {
    if (visible(el)) out[key] = read(el);
    Array.from(el.children).forEach((child, i) => {
      const tag = child.tagName.toLowerCase();
      if (tag === "script" || tag === "style" || tag === "link") return;
      if (getComputedStyle(child).display === "none") return;
      const cls = (child.getAttribute("class") ?? "").trim().split(/\s+/).filter(Boolean).join(".");
      walk(child, `${key} > ${tag}${cls ? "." + cls : ""}[${i}]`);
    });
  };
  walk(document.body, "body");
  const sheets = Array.from(document.styleSheets).map((s) => {
    const owner = s.ownerNode as HTMLElement | null;
    const tag = owner ? owner.tagName.toLowerCase() : "constructed";
    const data = owner
      ? Array.from(owner.attributes).filter((a) => a.name.startsWith("data-")).map((a) => a.name).join(",")
      : "";
    const href = s.href ? new URL(s.href).pathname.replace(/-[A-Za-z0-9_-]{8}\./, ".") : "";
    let layered = "unreadable";
    try {
      const rules = Array.from(s.cssRules).filter((r) => r.constructor.name !== "CSSLayerStatementRule");
      const inLayer = rules.filter((r) => r.constructor.name === "CSSLayerBlockRule").length;
      layered = rules.length === 0 ? "empty" : inLayer === rules.length ? "in a layer" : inLayer === 0 ? "no layer" : "mixed";
    } catch {
      /* cross-origin sheet */
    }
    return `${tag} ${href} ${data} -> ${layered}`.replace(/\s+/g, " ");
  });
  return { elements: out, sheets };
}

/** Key of one element, built the same way as in collect(). */
async function keyOf(page: Page, selector: string): Promise<string | null> {
  return page.evaluate((sel) => {
    const all = Array.from(document.querySelectorAll(sel));
    const el = all.find((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    if (!el) return null;
    const parts: string[] = [];
    for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
      const parent: Element = n.parentElement!;
      const cls = (n.getAttribute("class") ?? "").trim().split(/\s+/).filter(Boolean).join(".");
      parts.unshift(`${n.tagName.toLowerCase()}${cls ? "." + cls : ""}[${Array.from(parent.children).indexOf(n)}]`);
    }
    parts.unshift("body");
    return parts.join(" > ");
  }, selector);
}

async function stylesOf(page: Page, selector: string): Promise<Record<string, string>> {
  return page.evaluate(
    ({ sel, props }) => {
      const el = Array.from(document.querySelectorAll(sel)).find((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      })!;
      const cs = getComputedStyle(el);
      const o: Record<string, string> = {};
      for (const p of props) o[p] = cs.getPropertyValue(p);
      return o;
    },
    { sel: selector, props: PROPS },
  );
}

async function record(page: Page) {
  await settle(page);
  const base = await page.evaluate(collect, PROPS);
  const states: Record<string, { key: string; styles: Record<string, string> }> = {};
  for (const [kind, selector] of INTERACTIVE) {
    const key = await keyOf(page, selector);
    if (!key) continue;
    const target = page.locator(selector).filter({ visible: true }).first();
    // Raw mouse and focus, no actionability waits: some states have an overlay open.
    const box = (await target.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(200);
    states[`${kind} hover`] = { key, styles: await stylesOf(page, selector) };
    await page.mouse.move(0, 0);
    await page.keyboard.press("Shift"); // makes the next focus keyboard-style (:focus-visible)
    await target.evaluate((e) => (e as HTMLElement).focus());
    await page.waitForTimeout(200);
    states[`${kind} focus`] = { key, styles: await stylesOf(page, selector) };
    await target.evaluate((e) => (e as HTMLElement).blur());
    await page.waitForTimeout(100);
  }
  return { elements: base.elements, sheets: base.sheets, states };
}

type Record_ = Awaited<ReturnType<typeof record>>;

function compare(before: Record_, after: Record_): string[] {
  const diffs: string[] = [];
  const keys = new Set([...Object.keys(before.elements), ...Object.keys(after.elements)]);
  for (const k of keys) {
    const a = before.elements[k];
    const b = after.elements[k];
    if (!a || !b) {
      diffs.push(`${k} | (element) | ${a ? "present" : "missing"} | ${b ? "present" : "missing"}`);
      continue;
    }
    for (const p of PROPS) if (a[p] !== b[p]) diffs.push(`${k} | ${p} | ${a[p]} | ${b[p]}`);
  }
  const names = new Set([...Object.keys(before.states), ...Object.keys(after.states)]);
  for (const n of names) {
    const a = before.states[n];
    const b = after.states[n];
    if (!a || !b) {
      diffs.push(`[${n}] | (state) | ${a ? "present" : "missing"} | ${b ? "present" : "missing"}`);
      continue;
    }
    if (a.key !== b.key) diffs.push(`[${n}] | (element key) | ${a.key} | ${b.key}`);
    for (const p of PROPS) if (a.styles[p] !== b.styles[p]) diffs.push(`[${n}] ${a.key} | ${p} | ${a.styles[p]} | ${b.styles[p]}`);
  }
  // Which sheets are present is compared; the layer flag after " -> " is not (FP10 changes it on purpose).
  const ids = (sheets: string[]) => sheets.map((s) => s.split(" -> ")[0]);
  const sa = ids(before.sheets).join("\n");
  const sb = ids(after.sheets).join("\n");
  if (sa !== sb) diffs.push(`(stylesheets) | list | ${before.sheets.join(" ; ")} | ${after.sheets.join(" ; ")}`);
  return diffs;
}

test.describe("parity", () => {
  test.skip(MODE !== "record" && MODE !== "check", "style parity: run with FP_PARITY=record or FP_PARITY=check");
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });

  for (const theme of ["light", "dark"] as const) {
    test.describe(theme, () => {
      test.use({ colorScheme: theme });
      for (const surface of SURFACES) {
        test(`${surface.name} (${theme})`, async ({ page }) => {
          await surface.run(page);
          const now = await record(page);
          const file = path.join(DIR, `${surface.name}-${theme}.json`);
          if (MODE === "record") {
            fs.mkdirSync(DIR, { recursive: true });
            fs.writeFileSync(file, JSON.stringify(now, null, 1));
            return;
          }
          expect(fs.existsSync(file), `no recorded file ${file}; run with FP_PARITY=record first`).toBe(true);
          const before = JSON.parse(fs.readFileSync(file, "utf8")) as Record_;
          const diffs = compare(before, now);
          if (before.sheets.join("\n") !== now.sheets.join("\n")) {
            // Information only, never a failure.
            console.log(`[parity info] ${surface.name}-${theme} stylesheet layer flags: before ${before.sheets.join(" ; ")} | after ${now.sheets.join(" ; ")}`);
          }
          const shown = diffs.slice(0, 50).join("\n");
          expect(diffs.length, `${diffs.length} difference(s); first ${Math.min(50, diffs.length)} (element | property | before | after):\n${shown}`).toBe(0);
        });
      }
    });
  }
});
