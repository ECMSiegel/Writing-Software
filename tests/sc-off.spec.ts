import { test, expect, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";

// SC-6 step 1 (and SC-19): with "Scroll through sections" off, or stored as anything but `true`, the writer is
// exactly today's: one paper, one textbox named exactly "Writing editor", and the same element tree. The
// fingerprint is every element under `.writer`, depth first: tag, classes, aria-label. Style values are left out,
// and so are the classes that only say where focus or the pointer is right now.
const VOLATILE = /^(ProseMirror-focused|focus-visible|is-hover|is-revealed)$/;

async function fingerprint(page: Page): Promise<string[]> {
  return page.locator(".writer").first().evaluate((root, volatile) => {
    const skip = new RegExp(volatile);
    const out: string[] = [];
    const walk = (el: Element, depth: number) => {
      const classes = [...el.classList].filter((c) => !skip.test(c)).sort().join(".");
      const label = el.getAttribute("aria-label");
      out.push(`${depth} ${el.tagName.toLowerCase()}${classes ? "." + classes : ""}${label ? ` [${label}]` : ""}`);
      for (const child of el.children) walk(child, depth + 1);
    };
    walk(root, 0);
    return out;
  }, VOLATILE.source);
}

/** A short, stable digest of the fingerprint (FNV-1a, 32 bit), so the constant stays one line. */
function digest(lines: string[]): string {
  let h = 0x811c9dc5;
  for (const ch of lines.join("\n")) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${lines.length}:${h.toString(16)}`;
}

// Recorded on the untouched tree (2026-12-16, before SC-6 changed WriterShell), Chromium preview, default window.
// Recorded again 2026-12-23 (0.8.0): the only differences from the 0.7.0 tree are the toolbar's (Insert and Lists are
// one icon each, Move to Fragments its own button, so Spacing and Page setup stay on the bar) and `page-slide`.
// Once more 2026-12-24: two `page-edge` boxes at its end, to edit the page header and footer in place (F8).
// And 2026-12-24 (F10): Page setup is off the bar, so Focus mode and Prose check stay on it. Nothing else differs.
const RECORDED = "169:c8c18497";

const CASES: { name: string; scroll?: unknown }[] = [
  { name: "absent" },
  { name: "false", scroll: false },
  { name: "the string \"true\"", scroll: "true" },
  { name: "the number 1", scroll: 1 },
];

for (const c of CASES) {
  test(`setting ${c.name}: one paper, one "Writing editor", today's writer tree`, async ({ page }) => {
    await seedSections(page, { count: 3, ...(c.scroll === undefined ? {} : { scroll: c.scroll }) });
    const writer = page.locator(".writer");
    await expect(writer).toHaveCount(1);
    await expect(page.locator(".editor-paper")).toHaveCount(1);
    await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toHaveCount(1);
    await expect(page.getByRole("textbox", { name: /Writing editor/ })).toHaveCount(1);
    await expect(page.locator(".section-scroll, .section-slot")).toHaveCount(0);
    // Let the page labels, sheets and the bar settle, then read it twice: the same both times.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const first = await fingerprint(page);
    await expect.poll(async () => digest(await fingerprint(page))).toBe(digest(first));
    expect(digest(first), first.join("\n")).toBe(RECORDED);
  });
}
