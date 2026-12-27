import { expect, test, type Page } from "@playwright/test";
import { emptyPagesPdf, textPdf } from "../src/research/pdf/testPdfs";
import { drawnCanvases, projectWithPdf, region, toolbar } from "./helpers/pdf";

// PV-14: the limits of the PDF viewer, in Chromium: memory on a long PDF, a PDF with no text, a damaged file.
// PDFs are made here with pdf-lib.

const heapMB = (page: Page) =>
  page.evaluate(() => {
    const memory = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    return memory ? memory.usedJSHeapSize / (1024 * 1024) : null;
  });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
});

test("(f) memory on a 300-page PDF: at most 9 drawn canvases at any sample, heap under 300 MB (Chromium only)", async ({ page }) => {
  test.setTimeout(240_000);
  const pages = Array.from({ length: 300 }, (_, i) => [`Page ${i + 1} of the long file`]);
  const open = await projectWithPdf(page, "Limits long", "long.pdf", await textPdf(pages));
  await open.click();
  const scroll = region(page, "long.pdf");
  await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);
  await scroll.focus();
  let most = 0;
  const sample = async () => {
    most = Math.max(most, await drawnCanvases(page));
  };
  for (let i = 1; i <= 300; i++) {
    await page.keyboard.press("PageDown");
    if (i % 10 === 0) await sample();
  }
  await page.keyboard.press("End");
  await expect(toolbar(page).getByRole("textbox", { name: "Page", exact: true })).toHaveValue("300");
  await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  await sample();
  expect(most).toBeLessThanOrEqual(9);
  const heap = await heapMB(page);
  if (heap !== null) expect(heap).toBeLessThan(300);
});

test("(g) a PDF with no text draws its pages and the find bar says No matches, with no error", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const open = await projectWithPdf(page, "Limits scan", "scan.pdf", await emptyPagesPdf(3));
  await open.click();
  await expect(page.locator(".pdf-page")).toHaveCount(3);
  await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);
  const find = toolbar(page).getByRole("textbox", { name: "Find in this PDF", exact: true });
  await find.fill("anything");
  await find.press("Enter");
  await expect(toolbar(page).getByText("No matches", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
