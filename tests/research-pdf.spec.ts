import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

async function openResearch(page: Page) {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
}

async function addSource(page: Page, title: string) {
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Year", { exact: true }).fill("2026");
  return page.locator(".source-item").filter({ hasText: title });
}

test("a source PDF opens beside its section and survives reload", async ({ page }) => {
  const externalRequests: string[] = [];
  const pdfBytes = Buffer.from(await textPdf([["Source PDF page one"]]));
  await page.setViewportSize({ width: 2560, height: 1415 }); // WS-17: a PDF beside one writer does not tuck the sidebar
  await page.goto("/");
  const appOrigin = new URL(page.url()).origin;
  page.on("request", (request) => {
    if (new URL(request.url()).origin !== appOrigin)
      externalRequests.push(request.url());
  });
  await create(page, "PDF source");
  await openResearch(page);
  const source = await addSource(page, "A local source");
  await source
    .locator('.source-pdf-field input[type="file"]')
    .setInputFiles({
      name: "source.pdf",
      mimeType: "application/pdf",
      buffer: pdfBytes,
    });

  // Wave 9: the PDF control sits in the collapsed "More details".
  await source.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await expect(source.getByText("source.pdf", { exact: true })).toBeVisible();
  const sidebarPdf = page
    .locator('.sidebar [data-group="research"] .entry-main')
    .filter({ hasText: /^source\.pdf$/ });
  await expect(sidebarPdf).toBeVisible();
  await source.getByRole("button", { name: "Open beside" }).click();
  // PV-4: the pane is the viewer (a scroll region with page boxes), not the browser's PDF frame.
  const viewer = page.locator('[role="region"][aria-label="PDF: source.pdf"]');
  await expect(viewer).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(viewer.locator(".pdf-page")).toHaveCount(1);
  await expect(page.locator('.split-pane[data-side="left"]')).toHaveAttribute("data-focused", "");

  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.reload();
  await page.locator(".project-row").filter({ hasText: "PDF source" }).locator("button").first().click();
  await expect(viewer).toBeVisible();
  await expect(viewer.locator(".pdf-page")).toHaveCount(1);

  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(viewer).toHaveCount(0);
  await sidebarPdf.click();
  await expect(viewer).toBeVisible();
  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(viewer).toHaveCount(0);
  await openResearch(page);
  await source.locator(".source-toggle").click();
  await source.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await page.getByRole("button", { name: "Remove PDF" }).click();
  await expect(page.locator('.sidebar [data-group="research"] .entry-main').filter({ hasText: /^source\.pdf$/ })).toHaveCount(0);
  expect(externalRequests).toEqual([]);
});

test("source PDFs reject non-PDF bytes and files over 25 MB", async ({ page }) => {
  await page.goto("/");
  await create(page, "PDF validation");
  await openResearch(page);
  const source = await addSource(page, "Validation source");
  const input = source.locator('.source-pdf-field input[type="file"]');
  await input.setInputFiles({
    name: "not-really.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("not a PDF"),
  });
  await expect(page.getByRole("alert")).toContainText("Choose a PDF file.");
  await expect(source.getByText("not-really.pdf", { exact: true })).toHaveCount(0);

  const tooLarge = Buffer.alloc(25 * 1024 * 1024 + 1, 0x20);
  Buffer.from("%PDF-1.4", "ascii").copy(tooLarge);
  await input.setInputFiles({
    name: "too-large.pdf",
    mimeType: "application/pdf",
    buffer: tooLarge,
  });
  // The PDF slot's drop target refuses it before any bytes are read.
  await expect(page.locator(".research-status")).toContainText("PDFs must be 25 MB or smaller.");
  await expect(source.getByText("too-large.pdf", { exact: true })).toHaveCount(0);
});

// FX-17 (ledger FX-p): a word copied from the PDF pane pastes as plain text (no HTML, so no font or size comes along).
test("a word copied from the PDF pane puts only plain text on the clipboard", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  const pdfBytes = Buffer.from(await textPdf([["The government of the colony", "was well known to all."]]));
  await page.goto("/");
  await create(page, "PDF copy");
  await openResearch(page);
  const source = await addSource(page, "A local source");
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({ name: "source.pdf", mimeType: "application/pdf", buffer: pdfBytes });
  await source.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await expect(source.getByText("source.pdf", { exact: true })).toBeVisible();
  await source.getByRole("button", { name: "Open beside" }).click();
  const viewer = page.locator('[role="region"][aria-label="PDF: source.pdf"]');
  await expect(viewer.locator(".textLayer span").first()).toBeAttached({ timeout: 15_000 });

  const word = viewer.locator(".textLayer span", { hasText: "government" }).first();
  await word.dblclick();
  const selected = await page.evaluate(() => window.getSelection()?.toString().trim() ?? "");
  expect(selected).toBe("government");

  const copied = await word.evaluate((el) => {
    const data = new DataTransfer();
    const event = new ClipboardEvent("copy", { clipboardData: data, bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return { plain: data.getData("text/plain"), html: data.getData("text/html"), types: [...data.types], prevented: event.defaultPrevented };
  });
  expect(copied.plain).toBe("government");
  expect(copied.html).toBe("");
  expect(copied.types).toEqual(["text/plain"]);
  expect(copied.prevented).toBe(true);
  // The selection stays where it was.
  expect(await page.evaluate(() => window.getSelection()?.toString().trim() ?? "")).toBe("government");
});

test("a right-to-left word copied from the PDF pane keeps logical order and plain text only", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  const pdfBytes = readFileSync("src/research/pdf/fixtures/rtl-sample.pdf");
  await page.goto("/");
  await create(page, "PDF RTL copy");
  await openResearch(page);
  const source = await addSource(page, "RTL source");
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({ name: "rtl-sample.pdf", mimeType: "application/pdf", buffer: pdfBytes });
  await source.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await expect(source.getByText("rtl-sample.pdf", { exact: true })).toBeVisible();
  await source.getByRole("button", { name: "Open beside" }).click();
  const viewer = page.locator('[role="region"][aria-label="PDF: rtl-sample.pdf"]');
  await expect(viewer.locator(".textLayer span").first()).toBeAttached({ timeout: 15_000 });

  const word = viewer.locator(".textLayer span", { hasText: /^שלום$/ }).first();
  await word.dblclick();
  const selected = await page.evaluate(() => window.getSelection()?.toString().trim() ?? "");
  expect(selected).toBe("\u05e9\u05dc\u05d5\u05dd");

  const copied = await word.evaluate((el) => {
    const data = new DataTransfer();
    const event = new ClipboardEvent("copy", { clipboardData: data, bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return { plain: data.getData("text/plain"), html: data.getData("text/html"), types: [...data.types], prevented: event.defaultPrevented };
  });
  expect(copied.plain).toBe("\u05e9\u05dc\u05d5\u05dd");
  expect([...copied.plain].map((c) => c.codePointAt(0))).toEqual([0x05e9, 0x05dc, 0x05d5, 0x05dd]);
  expect(copied.html).toBe("");
  expect(copied.types).toEqual(["text/plain"]);
  expect(copied.prevented).toBe(true);
});
