import { expect, test, type Page } from "@playwright/test";
import { emptyPagesPdf, textPdf } from "../src/research/pdf/testPdfs";

// PV-14: the limits of the PDF viewer, in Chromium: memory on a long PDF, a PDF with no text, a damaged file.
// PDFs are made here with pdf-lib. Nothing is written under docs/.

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

/** A project with one source that has the PDF attached; returns the source's "Open beside" button. */
async function projectWithPdf(page: Page, title: string, fileName: string, bytes: Uint8Array): Promise<Locator> {
  await page.goto("/");
  await create(page, title);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A local source");
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Year", { exact: true }).fill("2026");
  const source = page.locator(".source-item").filter({ hasText: "A local source" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: fileName,
    mimeType: "application/pdf",
    buffer: Buffer.from(bytes),
  });
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await expect(source.getByText(fileName, { exact: true })).toBeVisible();
  return source.getByRole("button", { name: "Open beside" });
}

const region = (page: Page, fileName: string) => page.locator(`[role="region"][aria-label="PDF: ${fileName}"]`);
const toolbar = (page: Page) => page.getByRole("navigation", { name: "PDF controls" });
const drawnCanvases = (page: Page) =>
  page.locator(".pdf-viewer canvas").evaluateAll((all) => all.filter((c) => (c as HTMLCanvasElement).width > 0).length);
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
  await page.waitForTimeout(500);
  await sample();
  for (let i = 1; i <= 300; i++) {
    await page.keyboard.press("PageUp");
    if (i % 10 === 0) await sample();
  }
  await page.waitForTimeout(500);
  await sample();
  expect(most).toBeLessThanOrEqual(9);
  const heap = await heapMB(page);
  test.info().annotations.push({ type: "most-live-canvases", description: String(most) });
  test.info().annotations.push({ type: "heap-mb", description: heap === null ? "not available" : heap.toFixed(1) });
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

test("(h) a damaged file shows the existing fallback and raises no uncaught error", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const open = await projectWithPdf(page, "Limits damaged", "damaged.pdf", new Uint8Array(Buffer.from("%PDF-1.7\nthis is not a real pdf, only garbage bytes \u0000\u0001\u0002 xref trailer")));
  await open.click();
  const shown = page.locator("iframe.pdf-pane-frame, [role=\"alert\"]").first();
  await expect(shown).toBeVisible({ timeout: 15000 });
  test.info().annotations.push({ type: "shown", description: await shown.evaluate((el) => `${el.tagName} ${el.textContent ?? ""}`) });
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});
