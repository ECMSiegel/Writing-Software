import { expect, test, type Locator, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { tabKey } from "./helpers/tab";

// PV-7: select text in the PDF pane, highlight it, see the highlight come back after a restart, remove it.
// Test PDFs are made here with pdf-lib; no file in the repository and none of the owner's PDFs.

const LINE = "The interpretation of historical documents matters.";
const PAGES = [
  ["Chapter one", LINE, "A third line of the first page."],
  ["Second page", "Nothing is highlighted on this page."],
];

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
}

async function openBeside(page: Page): Promise<Locator> {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  const source = page.locator(".source-item").filter({ hasText: "A local source" });
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  return source.getByRole("button", { name: "Open beside" });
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

/** The saved project (src/storage.ts keeps it under folio.preview.project.<id>). */
const storedProject = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."));
    return key ? JSON.parse(localStorage.getItem(key)!) : null;
  });
const storedHighlights = async (page: Page) => (await storedProject(page))?.research?.highlights ?? [];

const region = (page: Page, fileName: string) => page.locator(`[role="region"][aria-label="PDF: ${fileName}"]`);
const toolbar = (page: Page) => page.getByRole("navigation", { name: "PDF controls" });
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
  if (!(await page.getByRole("textbox", { name: "Writing editor" }).isVisible().catch(() => false)))
    await page.getByText("Highlight restart").first().click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  // The app may bring the open PDF back by itself; if not, open it again from the source.
  await region(page, "marks.pdf").waitFor({ timeout: 8000 }).catch(() => undefined);
  if (!(await region(page, "marks.pdf").isVisible())) await (await openBeside(page)).click();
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

for (const palette of ["plain", "color"] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`SHOTS ${palette} ${scheme}`, async ({ page }, testInfo) => {
      test.setTimeout(150_000);
      await page.addInitScript((p) => {
        if (p === "color")
          localStorage.setItem(
            "folio.workspace.appearance",
            JSON.stringify({ theme: "system", palette: "color", sections: { manuscript: "blue", fragments: "green", research: "orange" } }),
          );
      }, palette);
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "no-preference" });
      const open = await projectWithPdf(page, `Highlight shots ${palette} ${scheme}`, "marks.pdf", await textPdf(PAGES));
      await open.click();
      await expect(lineSpan(page)).toBeAttached();
      await highlightTheLine(page);
      await expect(marks(page)).toHaveCount(1);
      for (const width of [900, 1280, 1600]) {
        await page.setViewportSize({ width, height: 800 });
        await expect(marks(page)).toHaveCount(1);
        await expect(lineSpan(page)).toBeAttached();
        const name = `${palette}-${scheme}-${width}`;
        await clickBlankPage(page);
        await page.screenshot({ path: testInfo.outputPath(`${name}-rest.png`) });
        // Off and on again: after a click, WebKit's Tab goes on from the clicked spot, which lies past the highlight.
        await region(page, "marks.pdf").evaluate((el: HTMLElement) => el.blur());
        await region(page, "marks.pdf").focus();
        await page.keyboard.press(tabKey(page));
        await expect(marks(page).first()).toBeFocused();
        await page.screenshot({ path: testInfo.outputPath(`${name}-focus-highlight.png`) });
        await removeButton(page).hover();
        await page.screenshot({ path: testInfo.outputPath(`${name}-hover-remove.png`) });
        await page.mouse.move(0, 0);
      }
    });
  }
}
