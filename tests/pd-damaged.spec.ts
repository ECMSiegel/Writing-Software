import { expect, test, type Locator, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";

// PD-7: a damaged PDF says the file is the problem; a blocked reader still says the reader did not start.

const READER_FILES = /\/(pdfWorker[^/]*|pdf\.worker\.min[^/]*|pdf\.min[^/]*)$/;
const DAMAGED = new Uint8Array(Buffer.from("%PDF-1.7\nthis is not a real pdf, only garbage bytes \u0000\u0001\u0002 xref trailer"));

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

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

const DAMAGED_LINE = "This PDF could not be read, so its text tools are off. The file may be damaged.";
const READER_LINE = "Text tools need the PDF reader, which did not start here.";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
});

test("a damaged file says the file is the problem, not the reader", async ({ page }) => {
  const open = await projectWithPdf(page, "Damaged file", "damaged.pdf", DAMAGED);
  await open.click();
  const line = page.locator(".pdf-pane-loading");
  await expect(line).toHaveText(DAMAGED_LINE, { timeout: 15000 });
  await expect(line).not.toContainText("PDF reader");
  await expect(page.locator("iframe.pdf-pane-frame")).toBeAttached();
});

test("a blocked reader still says the reader did not start", async ({ page }) => {
  await page.route(READER_FILES, (route) => route.abort());
  const open = await projectWithPdf(page, "Blocked reader", "text.pdf", await textPdf([["The government of the colony", "was well known to all."]]));
  await open.click();
  await expect(page.locator(".pdf-pane-loading")).toHaveText(READER_LINE, { timeout: 15000 });
});

for (const size of [{ width: 2560, height: 1415 }, { width: 1240, height: 840 }]) {
  for (const scheme of ["light", "dark"] as const) {
    test(`pictures: the damaged file's pane ${size.width}x${size.height} ${scheme}`, async ({ page }, testInfo) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme });
      const open = await projectWithPdf(page, "Damaged shots", "damaged.pdf", DAMAGED);
      await open.click();
      await expect(page.locator(".pdf-pane-loading")).toHaveText(DAMAGED_LINE, { timeout: 15000 });
      await expect(page.locator("iframe.pdf-pane-frame")).toBeAttached();
      await page.screenshot({ path: testInfo.outputPath(`damaged-${size.width}-${scheme}.png`) });
    });
  }
}
