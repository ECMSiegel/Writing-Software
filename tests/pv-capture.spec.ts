import { expect, test, type Page } from "@playwright/test";
import { labelledPdf, textPdf } from "../src/research/pdf/testPdfs";
import { projectWithPdf, region, storedProject, toolbar } from "./helpers/pdf";
import { create } from "./pages-helpers";
import { tabKey } from "./helpers/tab";

// PV-9: capture a quote from a selection in the PDF pane, with the printed page number filled in.
// Test PDFs are made here with pdf-lib; no file in the repository and none of the owner's PDFs.

const captureButton = (page: Page) => toolbar(page).getByRole("button", { name: "Capture quote", exact: true });
const dialog = (page: Page) => page.getByRole("dialog", { name: "Capture quote" });
const lineOf = (page: Page, index: number) => page.locator(`.pdf-page[data-page-index="${index}"] .textLayer span`).first();

async function goToPage(page: Page, typed: string) {
  const box = toolbar(page).getByRole("textbox", { name: "Page" });
  await box.fill(typed);
  await box.press("Enter");
}

// Pages 1 and 2 are labelled i and ii; the next three are 201, 202 and 203 ("Page 3 of the file" is the first of those).
const labelled = () => labelledPdf([{ style: "r", pages: 2 }, { style: "D", start: 201, pages: 3 }]);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
});

test("(a) a selected line is captured with the printed page number", async ({ page }) => {
  const open = await projectWithPdf(page, "Capture a", "labels.pdf", await labelled());
  await open.click();
  await expect(region(page, "labels.pdf")).toBeVisible();
  await goToPage(page, "202");
  await expect(lineOf(page, 3)).toHaveText("Page 4 of the file");
  await lineOf(page, 3).click({ clickCount: 3 });
  await expect(captureButton(page)).toBeEnabled();
  await captureButton(page).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByLabel("Quotation")).toHaveValue("Page 4 of the file");
  await expect(dialog(page).getByLabel("Page", { exact: true })).toHaveValue("202");
  await expect(dialog(page).getByRole("button", { name: "Source", exact: true })).toContainText("Ada Example");
});

test("(b) Save to source stores a quote note with the page", async ({ page }) => {
  const open = await projectWithPdf(page, "Capture b", "labels.pdf", await labelled());
  await open.click();
  await goToPage(page, "202");
  await lineOf(page, 3).click({ clickCount: 3 });
  await captureButton(page).click();
  await dialog(page).getByRole("button", { name: "Save to source" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(async () => (await storedProject(page))?.research?.notes?.length).toBe(1);
  const project = await storedProject(page);
  const [note] = project.research.notes;
  expect(note).toMatchObject({ kind: "quote", text: "Page 4 of the file", sourceId: project.research.sources[0].id, locator: "202" });
});

test("(c) Save and insert puts the quote and a footnote with the page in the manuscript", async ({ page }) => {
  const open = await projectWithPdf(page, "Capture c", "labels.pdf", await labelled());
  await open.click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await goToPage(page, "202");
  await lineOf(page, 3).click({ clickCount: 3 });
  await captureButton(page).click();
  await dialog(page).getByRole("button", { name: "Save and insert" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toContainText("“Page 4 of the file”");
  await expect.poll(async () => (await storedProject(page))?.research?.footnotes?.length).toBe(1);
  const project = await storedProject(page);
  expect(project.research.footnotes[0]).toMatchObject({ locator: "202", sourceId: project.research.sources[0].id });
});

test("(d) a PDF with no labels fills the page number", async ({ page }) => {
  const open = await projectWithPdf(page, "Capture d", "plain.pdf", await textPdf([["First page text"], ["Second page text"], ["Third page text"]]));
  await open.click();
  await goToPage(page, "3");
  await expect(lineOf(page, 2)).toHaveText("Third page text");
  await lineOf(page, 2).click({ clickCount: 3 });
  await captureButton(page).click();
  await expect(dialog(page).getByLabel("Page", { exact: true })).toHaveValue("3");
});

test("(e) a selection across two pages fills the first page's label", async ({ page }) => {
  const open = await projectWithPdf(page, "Capture e", "labels.pdf", await labelled());
  await open.click();
  await goToPage(page, "202");
  await expect(lineOf(page, 3)).toBeAttached();
  await expect(lineOf(page, 4)).toBeAttached();
  await page.evaluate(() => {
    const first = document.querySelector('.pdf-page[data-page-index="3"] .textLayer span')!.firstChild!;
    const second = document.querySelector('.pdf-page[data-page-index="4"] .textLayer span')!.firstChild!;
    const range = document.createRange();
    range.setStart(first, 0);
    range.setEnd(second, (second.textContent ?? "").length);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await expect(captureButton(page)).toBeEnabled();
  await expect(toolbar(page).getByRole("button", { name: "Highlight", exact: true })).toBeDisabled();
  await captureButton(page).click();
  await expect(dialog(page).getByLabel("Page", { exact: true })).toHaveValue("202");
  await expect(dialog(page).getByLabel("Quotation")).toHaveValue(/Page 4 of the file.*Page 5 of the file/);
});

test("(f) a selection that is not in the page's text is still captured as it is", async ({ page }) => {
  const open = await projectWithPdf(page, "Capture f", "plain.pdf", await textPdf([["First page text"]]));
  await open.click();
  await expect(lineOf(page, 0)).toBeAttached();
  await lineOf(page, 0).evaluate((el) => {
    el.textContent = "Words that the page text does not hold";
  });
  await lineOf(page, 0).click({ clickCount: 3 });
  await expect(captureButton(page)).toBeEnabled();
  await expect(toolbar(page).getByRole("button", { name: "Highlight", exact: true })).toBeDisabled();
  await captureButton(page).click();
  await expect(dialog(page).getByLabel("Quotation")).toHaveValue("Words that the page text does not hold");
  await expect(dialog(page).getByLabel("Page", { exact: true })).toHaveValue("1");
});

test("(g) keyboard only: find a phrase, Tab to Capture quote, Enter", async ({ page }) => {
  const open = await projectWithPdf(page, "Capture g", "plain.pdf", await textPdf([["Opening words"], ["The archive is open to all scholars."]]));
  await open.click();
  await expect(lineOf(page, 1)).toBeAttached();
  const find = toolbar(page).getByRole("textbox", { name: "Find in this PDF" });
  await find.click();
  await find.fill("archive is open");
  await find.press("Enter");
  await expect(find).toHaveAccessibleDescription("1 of 1");
  for (let i = 0; i < 6 && (await page.evaluate(() => document.activeElement?.textContent)) !== "Capture quote"; i++) await page.keyboard.press(tabKey(page));
  await expect(captureButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog(page).getByLabel("Quotation")).toHaveValue("archive is open");
  await expect(dialog(page).getByLabel("Page", { exact: true })).toHaveValue("2");
});

test("(i) a standalone PDF: the quote box asks for a source, and Save waits for one", async ({ page }) => {
  await create(page, "Capture i");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A local source");
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.locator('input[type="file"][aria-label="PDF file"]').setInputFiles({ name: "loose.pdf", mimeType: "application/pdf", buffer: Buffer.from(await labelled()) });
  const item = page.locator(".pdf-item").filter({ hasText: "loose.pdf" });
  await expect(item).toBeVisible();
  await item.getByRole("button", { name: "Open beside" }).click();
  await expect(region(page, "loose.pdf")).toBeVisible();
  await goToPage(page, "202");
  await expect(lineOf(page, 3)).toHaveText("Page 4 of the file");
  await lineOf(page, 3).click({ clickCount: 3 });
  await expect(captureButton(page)).toBeEnabled();
  await captureButton(page).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByLabel("Quotation")).toHaveValue("Page 4 of the file");
  await expect(dialog(page).getByLabel("Page", { exact: true })).toHaveValue("202");
  const sourceBox = dialog(page).getByRole("button", { name: "Source", exact: true });
  await expect(sourceBox).toContainText("Choose a source");
  const save = dialog(page).getByRole("button", { name: "Save to source" });
  await expect(save).toBeDisabled();
  await sourceBox.click();
  await page.getByRole("option", { name: "Ada Example -- A local source" }).click();
  await expect(sourceBox).toContainText("Ada Example");
  await expect(save).toBeEnabled();
});
