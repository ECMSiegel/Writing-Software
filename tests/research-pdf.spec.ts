import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { addSourceWithPdf, region } from "./helpers/pdf";
import { enterSource, openResearch } from "./helpers/research";
import { create } from "./pages-helpers";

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
  const source = await enterSource(page, "A local source");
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

test("source PDFs reject non-PDF bytes", async ({ page }) => {
  await create(page, "PDF validation");
  await openResearch(page);
  const source = await enterSource(page, "Validation source");
  const input = source.locator('.source-pdf-field input[type="file"]');
  await input.setInputFiles({
    name: "not-really.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("not a PDF"),
  });
  await expect(page.getByRole("alert")).toContainText("Choose a PDF file.");
  await expect(source.getByText("not-really.pdf", { exact: true })).toHaveCount(0);
});

/** A source with this PDF, open beside the writing; returns the pane's pages once their text is there. */
async function openBeside(page: Page, title: string, name: string, bytes: Uint8Array) {
  const source = await addSourceWithPdf(page, title, name, bytes);
  await source.getByRole("button", { name: "Open beside" }).click();
  const viewer = region(page, name);
  await expect(viewer.locator(".textLayer span").first()).toBeAttached({ timeout: 15_000 });
  return viewer;
}

/** A copy event on the word, and what the pane's own handler put on it. */
const copyFrom = (word: Locator) =>
  word.evaluate((el) => {
    const data = new DataTransfer();
    const event = new ClipboardEvent("copy", { clipboardData: data, bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return { plain: data.getData("text/plain"), html: data.getData("text/html"), types: [...data.types], prevented: event.defaultPrevented };
  });

// FX-17 (ledger FX-p): a word copied from the PDF pane pastes as plain text (no HTML, so no font or size comes along).
test("a word copied from the PDF pane puts only plain text on the clipboard", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  const pdfBytes = await textPdf([["The government of the colony", "was well known to all."]]);
  await create(page, "PDF copy");
  await openResearch(page);
  const viewer = await openBeside(page, "A local source", "source.pdf", pdfBytes);

  const word = viewer.locator(".textLayer span", { hasText: "government" }).first();
  await word.dblclick();
  const selected = await page.evaluate(() => window.getSelection()?.toString().trim() ?? "");
  expect(selected).toBe("government");

  const copied = await copyFrom(word);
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
  await create(page, "PDF RTL copy");
  await openResearch(page);
  const viewer = await openBeside(page, "RTL source", "rtl-sample.pdf", pdfBytes);

  const word = viewer.locator(".textLayer span", { hasText: /^שלום$/ }).first();
  await word.dblclick();
  const selected = await page.evaluate(() => window.getSelection()?.toString().trim() ?? "");
  expect(selected).toBe("\u05e9\u05dc\u05d5\u05dd");

  const copied = await copyFrom(word);
  expect(copied.plain).toBe("\u05e9\u05dc\u05d5\u05dd");
});
