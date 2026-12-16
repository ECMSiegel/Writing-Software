import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";

async function openSplitPdf(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Split find mark");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Split source");
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Year", { exact: true }).fill("2026");
  const source = page.locator(".source-item").filter({ hasText: "Split source" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "split.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await textPdf([["The well-", "known resource of the committee and more words"]])),
  });
  await source.locator("details.source-more").evaluate((el) => ((el as HTMLDetailsElement).open = true));
  await source.getByRole("button", { name: "Open beside" }).click();
  await expect(page.locator('[role="region"][aria-label="PDF: split.pdf"]')).toBeVisible();
}

const find = (page: Page) => page.getByRole("textbox", { name: "Find in this PDF", exact: true });

/** Right edges (px) of the current hit's last mark and of the end of `end` in the text layer. */
const edges = (page: Page, end: string) =>
  page.locator(".pdf-page").evaluate((root, tail) => {
    const marks = root.querySelectorAll<HTMLElement>("[data-hit-current] .pdf-hit-rect");
    const mark = marks[marks.length - 1];
    const span = [...root.querySelectorAll<HTMLElement>(".textLayer span")].find((el) => el.textContent?.includes(tail));
    if (!mark || !span) return null;
    const node = span.firstChild!;
    const at = span.textContent!.indexOf(tail);
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + tail.length);
    return { markRight: mark.getBoundingClientRect().right, textRight: range.getBoundingClientRect().right };
  }, end);

// A match across the hyphenated line end, an unsplit match at the line's start, and a match ending mid-line:
// the mark's right edge is the text layer's real edge (within 1 px, card PD-5 step 1).
for (const [query, end] of [["well-known resource", "known resource"], ["known resource", "known resource"], ["committee and more", "committee and more"]]) {
  test(`find mark ends at the real end of the text: ${query}`, async ({ page }) => {
    await openSplitPdf(page);
    await find(page).fill(query);
    await find(page).press("Enter");
    await expect(page.locator("[data-hit-current]")).toHaveCount(1);
    let residual = 99;
    await expect.poll(async () => {
      const g = await edges(page, end);
      residual = g ? Math.abs(g.markRight - g.textRight) : 99;
      return residual;
    }).toBeLessThan(1);
    console.log(`PD-5 residual ${query}: ${residual.toFixed(3)} px`);
  });
}

/** A close-up around the end of "resource" on line 2: 140 x 60 px of the page at the window's size. */
async function closeUp(page: Page, path: string) {
  const box = await page.locator(".pdf-page").first().evaluate((root) => {
    const span = [...root.querySelectorAll<HTMLElement>(".textLayer span")].find((el) => el.textContent?.includes("known resource"))!;
    const range = document.createRange();
    range.setStart(span.firstChild!, "known ".length);
    range.setEnd(span.firstChild!, "known resource".length);
    const r = range.getBoundingClientRect();
    return { right: r.right, middle: (r.top + r.bottom) / 2 };
  });
  await page.screenshot({ path, clip: { x: box.right - 100, y: box.middle - 30, width: 140, height: 60 } });
}

// SHOTS: the split hit, then the same words selected in the text layer (the selection shows the real edge).
// Question: does the yellow mark end where the selected text ends?
for (const scheme of ["light", "dark"] as const) {
  test(`SHOTS: split find mark, ${scheme}`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openSplitPdf(page);
    await page.setViewportSize({ width: 2560, height: 1415 });
    await find(page).fill("well-known resource");
    await find(page).press("Enter");
    await expect(page.locator("[data-hit-current]")).toHaveCount(1);
    await page.waitForTimeout(400);
    await page.locator(".pdf-page").first().screenshot({ path: testInfo.outputPath(`split-hit-${scheme}-2560x1415.png`) });
    await page.screenshot({ path: testInfo.outputPath(`split-hit-window-${scheme}-2560x1415.png`) });
    await closeUp(page, testInfo.outputPath(`split-hit-end-closeup-${scheme}-2560x1415.png`));
    await page.locator(".pdf-page").evaluate((root) => {
      const span = [...root.querySelectorAll<HTMLElement>(".textLayer span")].find((el) => el.textContent?.includes("known resource"))!;
      const range = document.createRange();
      range.setStart(span.firstChild!, 0);
      range.setEnd(span.firstChild!, "known resource".length);
      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(range);
    });
    await page.waitForTimeout(200);
    await page.locator(".pdf-page").first().screenshot({ path: testInfo.outputPath(`split-hit-selected-${scheme}-2560x1415.png`) });
    await closeUp(page, testInfo.outputPath(`split-hit-selected-end-closeup-${scheme}-2560x1415.png`));
  });
}
