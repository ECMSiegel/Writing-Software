import { expect, test, type Locator, type Page } from "@playwright/test";
import { labelledPdf, textPdf } from "../src/research/pdf/testPdfs";
import { tabKey } from "./helpers/tab";

// PV-9: capture a quote from a selection in the PDF pane, with the printed page number filled in.
// Test PDFs are made here with pdf-lib; no file in the repository and none of the owner's PDFs.

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
}

/** A project with one source that has the PDF attached; leaves the source's "Open beside" button ready to press. */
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
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({ name: fileName, mimeType: "application/pdf", buffer: Buffer.from(bytes) });
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await expect(source.getByText(fileName, { exact: true })).toBeVisible();
  return source.getByRole("button", { name: "Open beside" });
}

const storedProject = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."));
    return key ? JSON.parse(localStorage.getItem(key)!) : null;
  });

const region = (page: Page, fileName: string) => page.locator(`[role="region"][aria-label="PDF: ${fileName}"]`);
const toolbar = (page: Page) => page.getByRole("navigation", { name: "PDF controls" });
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

test("(h) with the PDF reader unavailable there is no Capture quote button", async ({ page }) => {
  await page.route(/\/(pdfWorker[^/]*|pdf\.worker\.min[^/]*|pdf\.min[^/]*)$/, (route) => route.abort());
  const open = await projectWithPdf(page, "Capture h", "plain.pdf", await textPdf([["First page text"]]));
  await open.click();
  await expect(page.locator("iframe.pdf-pane-frame")).toBeVisible({ timeout: 15000 });
  await expect(page.locator(".pdf-viewer")).toHaveAttribute("data-pdf-worker-mode", "none");
  await expect(captureButton(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Close research", exact: true }).click(); // it has a Capture quote of its own
  await expect(page.getByRole("button", { name: /capture quote/i })).toHaveCount(0);
});

test("(i) a standalone PDF: the quote box asks for a source, and Save waits for one", async ({ page }) => {
  await page.goto("/");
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

for (const scheme of ["light", "dark"] as const) {
  test(`SHOTS ${scheme}`, async ({ page }, testInfo) => {
    test.setTimeout(150_000);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "no-preference" });
    const open = await projectWithPdf(page, `Capture shots ${scheme}`, "labels.pdf", await labelled());
    await open.click();
    await goToPage(page, "202");
    await expect(lineOf(page, 3)).toHaveText("Page 4 of the file");
    for (const width of [900, 1280, 1600]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(lineOf(page, 3)).toBeAttached();
      await lineOf(page, 3).click({ clickCount: 3 });
      await expect(captureButton(page)).toBeEnabled();
      await captureButton(page).click();
      await expect(dialog(page)).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`capture-${scheme}-${width}.png`) });
      await dialog(page).getByRole("button", { name: "Cancel" }).click();
      await expect(dialog(page)).toHaveCount(0);
    }
  });
}
