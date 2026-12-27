import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { projectWithPdf, region, toolbar } from "./helpers/pdf";

// PD-2: the find count ("1 of 12", "10 of 12") must not move Previous and Next. Twelve pages, each holding the phrase.
const PHRASE = "the red lantern";
const PAGES = Array.from({ length: 12 }, (_, i) => [`Page ${i + 1}`, `Here is ${PHRASE} on this page.`]);

async function openPdf(page: Page, pages: string[][] = PAGES) {
  await (await projectWithPdf(page, "Find count", "count.pdf", await textPdf(pages))).click();
  await expect(region(page, "count.pdf")).toBeVisible();
}

async function edges(page: Page) {
  const tb = toolbar(page);
  const previous = (await tb.getByRole("button", { name: "Previous", exact: true }).boundingBox())!;
  const next = (await tb.getByRole("button", { name: "Next", exact: true }).boundingBox())!;
  const status = (await tb.locator(".pdf-find-status").boundingBox())!;
  return { previous: previous.x, next: next.x, nextRight: next.x + next.width, status: status.x, gap: status.x - (next.x + next.width) };
}

test("(a) the buttons stay put from 1 of 12 to 10 of 12, and the count keeps one gap after Next", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openPdf(page);
  const tb = toolbar(page);
  const field = tb.getByRole("textbox", { name: "Find in this PDF" });
  await field.fill(PHRASE);
  await field.press("Enter");
  await expect(tb.locator(".pdf-find-status")).toHaveText("1 of 12");
  const first = await edges(page);
  for (let i = 0; i < 9; i++) await tb.getByRole("button", { name: "Next", exact: true }).click();
  await expect(tb.locator(".pdf-find-status")).toHaveText("10 of 12");
  const later = await edges(page);
  expect.soft(Math.abs(later.previous - first.previous), `Previous: ${first.previous} then ${later.previous}`).toBeLessThanOrEqual(0.5);
  expect.soft(Math.abs(later.next - first.next), `Next: ${first.next} then ${later.next}`).toBeLessThanOrEqual(0.5);
  expect.soft(Math.abs(later.gap - first.gap), `gap after Next: ${first.gap} then ${later.gap}`).toBeLessThanOrEqual(0.5);
});

// 300 pages, so the reading line runs to "Reading text 100 of 300" and stays long enough to be seen.
const LONG = Array.from({ length: 300 }, (_, i) => [`Page ${i + 1}`, `Here is ${PHRASE} on this page.`]);

type Reading = { text: string; right: number; toolbarRight: number; scrollWidth: number; clientWidth: number; previous: number; next: number };

for (const [width, height] of [[2560, 1415], [1440, 900]] as const) {
  test(`(b) the reading line (Reading text N of 300) is whole, inside the PDF toolbar, and the buttons do not move, ${width} x ${height}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height });
    await openPdf(page, LONG);
    const tb = toolbar(page);
    // Every reading line the app really draws is measured the moment it is drawn (it comes and goes as the text is read).
    await page.evaluate(() => {
      const seen: Reading[] = [];
      (window as unknown as { __reading: Reading[] }).__reading = seen;
      new MutationObserver(() => {
        const status = document.querySelector<HTMLElement>(".pdf-find-status");
        if (!status || !/^Reading text/.test(status.textContent ?? "")) return;
        const bar = status.closest("nav")!;
        const button = (name: string) => [...bar.querySelectorAll("button")].find((b) => b.textContent === name)!.getBoundingClientRect().x;
        seen.push({
          text: status.textContent ?? "",
          // Where its text really ends: a line spilling out of its box ends past the box.
          right: status.getBoundingClientRect().left + Math.max(status.scrollWidth, status.getBoundingClientRect().width),
          toolbarRight: bar.getBoundingClientRect().right,
          scrollWidth: status.scrollWidth,
          clientWidth: status.clientWidth,
          previous: button("Previous"),
          next: button("Next"),
        });
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    const field = tb.getByRole("textbox", { name: "Find in this PDF" });
    await field.fill(PHRASE);
    await field.press("Enter");
    await expect(tb.locator(".pdf-find-status")).toHaveText("1 of 300", { timeout: 60_000 });
    const count = await edges(page);
    const seen = await page.evaluate(() => (window as unknown as { __reading: Reading[] }).__reading);
    const longest = seen.reduce((a, b) => (b.text.length > a.text.length ? b : a), seen[0]);
    expect(seen.length, "a reading line was drawn").toBeGreaterThan(0);
    expect(longest.text).toMatch(/^Reading text \d{3} of 300$/);
    for (const r of seen) {
      expect.soft(r.right, `"${r.text}" ends inside the PDF toolbar`).toBeLessThanOrEqual(r.toolbarRight + 0.5);
      expect.soft(r.scrollWidth, `"${r.text}" is whole (not cut or spilling out of its box)`).toBeLessThanOrEqual(r.clientWidth);
      expect.soft(Math.abs(r.previous - count.previous), `Previous during "${r.text}"`).toBeLessThanOrEqual(0.5);
      expect.soft(Math.abs(r.next - count.next), `Next during "${r.text}"`).toBeLessThanOrEqual(0.5);
    }
  });
}
