import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { projectWithPdf, region, storedProject, toolbar } from "./helpers/pdf";
import { tabKey } from "./helpers/tab";

// PV-7: select text in the PDF pane, highlight it, see the highlight come back after a restart, remove it.
// Test PDFs are made here with pdf-lib; no file in the repository and none of the owner's PDFs.

const LINE = "The interpretation of historical documents matters.";
const PAGES = [
  ["Chapter one", LINE, "A third line of the first page."],
  ["Second page", "Nothing is highlighted on this page."],
];

const storedHighlights = async (page: Page) => (await storedProject(page))?.research?.highlights ?? [];

const highlightButton = (page: Page) => toolbar(page).getByRole("button", { name: "Highlight", exact: true });
const removeButton = (page: Page) => toolbar(page).getByRole("button", { name: "Remove highlight", exact: true });
const marks = (page: Page) => page.locator("[data-highlight-id]");
const lineSpan = (page: Page) => page.locator(".textLayer span").filter({ hasText: LINE }).first();

/** A plain click in the left margin of page 1, where no text is: nothing selected, no mark under it. */
async function clickBlankPage(page: Page) {
  const box = await page.locator(".pdf-page").first().boundingBox();
  await page.mouse.click(box!.x + 8, Math.max(box!.y, 130) + 200);
}

async function highlightTheLine(page: Page) {
  await lineSpan(page).click({ clickCount: 3 });
  await expect(highlightButton(page)).toBeEnabled();
  await highlightButton(page).click();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
});

test("(a) selecting a line and pressing Highlight draws a mark and saves a record", async ({ page }) => {
  const open = await projectWithPdf(page, "Highlight basics", "marks.pdf", await textPdf(PAGES));
  await open.click();
  await expect(region(page, "marks.pdf")).toBeVisible();
  await expect(lineSpan(page)).toBeAttached();
  await expect(marks(page)).toHaveCount(0);
  await highlightTheLine(page);
  await expect(marks(page)).toHaveCount(1);
  await expect.poll(async () => (await storedHighlights(page)).length).toBe(1);
  const project = await storedProject(page);
  const [record] = project.research.highlights;
  expect(record.text).toBe(LINE);
  expect(record.page).toBe(0);
  expect(record.assetId).toBe(project.research.sources[0].pdf.assetId);
  expect(record.rects.length).toBeGreaterThan(0);
  expect(record.before.length + record.after.length).toBeGreaterThan(0);
});

test("(b) the highlight is drawn again after a restart", async ({ page }) => {
  const open = await projectWithPdf(page, "Highlight restart", "marks.pdf", await textPdf(PAGES));
  await open.click();
  await expect(lineSpan(page)).toBeAttached();
  await highlightTheLine(page);
  await expect(marks(page)).toHaveCount(1);
  await expect.poll(async () => (await storedHighlights(page)).length).toBe(1);
  await page.reload();
  await page.getByText("Highlight restart").first().click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await expect(region(page, "marks.pdf")).toBeVisible();
  await expect(marks(page)).toHaveCount(1);
  await expect(marks(page).first()).toHaveAttribute("aria-label", `Highlight: ${LINE.slice(0, 40)}`);
  expect((await storedHighlights(page)).length).toBe(1);
});

test("(c) a highlight reached with Tab is removed with Delete", async ({ page }) => {
  const open = await projectWithPdf(page, "Highlight remove", "marks.pdf", await textPdf(PAGES));
  await open.click();
  await expect(lineSpan(page)).toBeAttached();
  await highlightTheLine(page);
  await expect(marks(page)).toHaveCount(1);
  await region(page, "marks.pdf").focus();
  await page.keyboard.press(tabKey(page));
  await expect(marks(page).first()).toBeFocused();
  await page.keyboard.press("Delete");
  await expect(marks(page)).toHaveCount(0);
  await expect.poll(async () => (await storedHighlights(page)).length).toBe(0);
});

test("(c2) Remove highlight takes away the mark that was clicked", async ({ page }) => {
  const open = await projectWithPdf(page, "Highlight button", "marks.pdf", await textPdf(PAGES));
  await open.click();
  await expect(lineSpan(page)).toBeAttached();
  await expect(removeButton(page)).toBeDisabled();
  await highlightTheLine(page);
  await expect(marks(page)).toHaveCount(1);
  // Click once on the marked line with nothing selected: that mark becomes the current one.
  await clickBlankPage(page);
  await lineSpan(page).click();
  await expect(removeButton(page)).toBeEnabled();
  await removeButton(page).click();
  await expect(marks(page)).toHaveCount(0);
  await expect.poll(async () => (await storedHighlights(page)).length).toBe(0);
});

test("(d) Highlight stays disabled while no text is selected", async ({ page }) => {
  const open = await projectWithPdf(page, "Highlight disabled", "marks.pdf", await textPdf(PAGES));
  await open.click();
  await expect(lineSpan(page)).toBeAttached();
  await expect(highlightButton(page)).toBeDisabled();
  // Drag across the blank bottom of the page: nothing is selected.
  const box = await page.locator(".pdf-page").first().boundingBox();
  await page.mouse.move(box!.x + 20, box!.y + box!.height - 60);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width - 20, box!.y + box!.height - 20, { steps: 4 });
  await page.mouse.up();
  await expect(highlightButton(page)).toBeDisabled();
  expect(await storedHighlights(page)).toHaveLength(0);
});
