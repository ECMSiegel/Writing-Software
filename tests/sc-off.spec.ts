import { test, expect } from "@playwright/test";
import { digest, fingerprint, RECORDED, seedSections } from "./helpers/sectionScroll";

// SC-6 step 1 (and SC-19): with "Scroll through sections" off, or stored as anything but `true`, the writer is
// exactly today's: one paper, one textbox named exactly "Writing editor", and the same element tree. The
// fingerprint is every element under `.writer`, depth first: tag, classes, aria-label. Style values are left out,
// and so are the classes that only say where focus or the pointer is right now.

const CASES: { name: string; scroll?: unknown }[] = [
  { name: "false", scroll: false },
  { name: "the string \"true\"", scroll: "true" },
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
