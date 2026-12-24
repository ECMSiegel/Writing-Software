import { expect, test, type Page } from "@playwright/test";
import { emptyPagesPdf, textPdf } from "../src/research/pdf/testPdfs";
import { showTuckedSidebar } from "./helpers/settings";

// PV-12: the "PDFs" tab of the Research panel and its "Check quotations" button.
// Test PDFs are made here with pdf-lib; no file in the repository and none of the owner's PDFs.

const READER_FILES = /\/(pdfWorker[^/]*|pdf\.worker\.min[^/]*|pdf\.min[^/]*)$/;
const SENTENCE = "The archive is open to all scholars who ask.";
const PAGES = [["Opening page of the book."], [SENTENCE, "A second line of the second page."], ["Closing page of the book."]];

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
}

/** Opens the Research panel and adds one source with a PDF attached. */
async function addSource(page: Page, name: string, author: string, fileName: string, bytes: Uint8Array) {
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).last().fill(name);
  await page.getByLabel("Authors", { exact: true }).last().fill(author);
  await page.getByLabel("Year", { exact: true }).last().fill("2026");
  const source = page.locator(".source-item").filter({ hasText: name });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({ name: fileName, mimeType: "application/pdf", buffer: Buffer.from(bytes) });
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await expect(source.getByText(fileName, { exact: true })).toBeVisible();
}

const storageKey = (page: Page) => page.evaluate(() => Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project.")) ?? "");
const storedRaw = (page: Page) => page.evaluate(() => {
  const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."));
  return key ? localStorage.getItem(key) : null;
});

type Item = { quote?: string; plain?: string; locator?: string; source?: string };

/** Writes a manuscript of cited quotations straight into the stored project (nothing is open in the app while it is written), then opens the project. */
async function seed(page: Page, title: string, items: Item[], sourceCount = 1) {
  await expect
    .poll(async () => {
      const sources: { pdf?: unknown }[] = JSON.parse((await storedRaw(page)) ?? "{}").research?.sources ?? [];
      return sources.length === sourceCount && sources.every((s) => s.pdf);
    })
    .toBe(true);
  await page.reload();
  await expect(page.getByText(title).first()).toBeVisible();
  await page.evaluate(
    ({ items }) => {
      const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."))!;
      const project = JSON.parse(localStorage.getItem(key)!);
      const sources = project.research.sources as { id: string; title: string }[];
      const footnotes: unknown[] = [];
      const paragraphs = items.map((item, i) => {
        const id = `fn-${i + 1}`;
        const owner = (item.source ? sources.find((s) => s.title === item.source) : sources[0])!;
        footnotes.push({ id, text: "", sourceId: owner.id, locator: item.locator, form: "auto" });
        const text = item.quote !== undefined ? `He wrote “${item.quote}”` : item.plain!;
        return { type: "paragraph", content: [{ type: "text", text }, { type: "footnoteReference", attrs: { id } }] };
      });
      const section = project.entries.find((e: { kind: string }) => e.kind === "section");
      section.content = { type: "doc", content: paragraphs };
      project.research.footnotes = footnotes;
      localStorage.setItem(key, JSON.stringify(project));
    },
    { items },
  );
  await page.reload();
  await page.getByText(title).first().click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
}

const tab = (page: Page) => page.getByRole("navigation", { name: "Research sections" }).getByRole("button", { name: "PDFs", exact: true });
const check = (page: Page) => page.getByRole("button", { name: "Check quotations", exact: true });
const rows = (page: Page) => page.locator("[data-quote-row]");

const FIVE: Item[] = [
  { quote: SENTENCE, locator: "2" },
  { quote: "The archive is open to some scholars who ask.", locator: "2" },
  { quote: SENTENCE, locator: "12" },
  { quote: "A sentence that appears nowhere in the book at all.", locator: "2" },
  { plain: "The archive was open to everyone.", locator: "2" },
];

async function oneSourceProject(page: Page, title: string, bytes: Uint8Array, items: Item[]) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await create(page, title);
  await addSource(page, "Smith book", "Smith", "smith.pdf", bytes);
  await seed(page, title, items);
}

test("(a) the PDFs tab shows only when the project has a PDF", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await create(page, "Quote tab none");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Research sections" })).toBeVisible();
  await expect(tab(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Smith book");
  const source = page.locator(".source-item").filter({ hasText: "Smith book" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({ name: "smith.pdf", mimeType: "application/pdf", buffer: Buffer.from(await textPdf(PAGES)) });
  await expect(tab(page)).toBeVisible();
});

test("(b) Check quotations lists four rows with their statuses and skips the paraphrase", async ({ page }) => {
  await oneSourceProject(page, "Quote rows", await textPdf(PAGES), FIVE);
  await tab(page).click();
  await check(page).click();
  await expect(rows(page)).toHaveCount(4);
  await expect(page.getByText("1 citation was not a quotation and was skipped")).toBeVisible();
  await expect(rows(page).nth(0)).toContainText("Exact");
  await expect(rows(page).nth(0)).toContainText("Cited page matches");
  await expect(rows(page).nth(1)).toContainText("Close, but different");
  await expect(rows(page).nth(2)).toContainText("Cited page 12; the words are on page 2");
  await expect(rows(page).nth(3)).toContainText("Not found in this PDF. The PDF's text may be out of order, for example on two-column pages, so check the page yourself.");
});

test("(c) a close row shows your word struck through and the PDF's word in bold", async ({ page }) => {
  await oneSourceProject(page, "Quote close", await textPdf(PAGES), FIVE);
  await tab(page).click();
  await check(page).click();
  const close = rows(page).nth(1);
  await expect(close.locator("del")).toHaveText("some");
  await expect(close.locator("strong").filter({ hasText: "all" })).toHaveCount(1);
  await expect(close.locator("mark")).toHaveCount(0);
});

test("(d) Go to citation selects the marker and Show in PDF opens the PDF at page 2 with the words marked", async ({ page }) => {
  await oneSourceProject(page, "Quote go", await textPdf(PAGES), FIVE);
  await tab(page).click();
  await check(page).click();
  await expect(rows(page)).toHaveCount(4);
  await rows(page).nth(0).getByRole("button", { name: "Go to citation" }).click();
  await expect(page.locator(".ProseMirror-selectednode")).toHaveCount(1);
  await rows(page).nth(0).getByRole("button", { name: "Show in PDF" }).click();
  await expect(page.locator('[role="region"][aria-label="PDF: smith.pdf"]')).toBeVisible();
  await expect(page.locator('.pdf-page[data-page-index="1"] [data-hit-current]')).toHaveCount(1);
});

test("(e) a scanned PDF says its quotations cannot be checked", async ({ page }) => {
  await oneSourceProject(page, "Quote scan", await emptyPagesPdf(3), [{ quote: SENTENCE, locator: "2" }]);
  await tab(page).click();
  await check(page).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("This PDF has no text the app can read (a scan?), so its quotations cannot be checked.");
});

test("(f) checking changes neither the manuscript nor the research data", async ({ page }) => {
  await oneSourceProject(page, "Quote same", await textPdf(PAGES), FIVE);
  await tab(page).click();
  const before = await storedRaw(page);
  await check(page).click();
  await expect(rows(page)).toHaveCount(4);
  expect(await storedRaw(page)).toBe(before);
  expect(await storageKey(page)).not.toBe("");
});

test("(g) with the PDF reader unavailable the rows say so", async ({ page }) => {
  await page.route(READER_FILES, (route) => route.abort());
  await oneSourceProject(page, "Quote no reader", await textPdf(PAGES), FIVE);
  await tab(page).click();
  await check(page).click();
  await expect(rows(page)).toHaveCount(4, { timeout: 15000 });
  await expect(rows(page).first()).toContainText("The PDF reader did not start, so quotations cannot be checked.");
});

test("(h) progress reads Checking 1 of 2 PDFs and Cancel stops it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await create(page, "Quote cancel");
  await addSource(page, "Smith book", "Smith", "smith.pdf", await textPdf(PAGES));
  await addSource(page, "Jones book", "Jones", "jones.pdf", await textPdf([["Another book entirely.", SENTENCE]]));
  await seed(page, "Quote cancel", [
    { quote: SENTENCE, locator: "2", source: "Smith book" },
    { quote: SENTENCE, locator: "2", source: "Jones book" },
  ], 2);
  await page.route(READER_FILES, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 4000));
    await route.continue().catch(() => undefined);
  });
  await tab(page).click();
  await check(page).click();
  await expect(page.getByText("Checking 1 of 2 PDFs")).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByText("Checking 1 of 2 PDFs")).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
  await expect(check(page)).toBeEnabled();
});

for (const scheme of ["light", "dark"] as const) {
  test(`SHOTS ${scheme}`, async ({ page }, testInfo) => {
    test.setTimeout(150_000);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "no-preference" });
    await oneSourceProject(page, `Quote shots ${scheme}`, await textPdf(PAGES), FIVE);
    await tab(page).click();
    await check(page).click();
    await expect(rows(page)).toHaveCount(4);
    for (const width of [900, 1280, 1600]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(rows(page)).toHaveCount(4);
      await page.screenshot({ path: testInfo.outputPath(`quote-check-${scheme}-${width}.png`) });
    }
  });
}

test("place lines show section, note count, and APA citation wording", async ({ page }) => {
  const three: Item[] = [
    { quote: SENTENCE, locator: "2" },
    { quote: SENTENCE, locator: "2" },
    { quote: SENTENCE, locator: "2" },
  ];
  await oneSourceProject(page, "Quote place three", await textPdf(PAGES), three);
  await tab(page).click();
  await check(page).click();
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).nth(0).locator(".quiet-note")).toHaveText("in Opening -- note 1 of 3");
  await expect(rows(page).nth(2).locator(".quiet-note")).toHaveText("in Opening -- note 3 of 3");
  await expect(rows(page).nth(0).getByRole("button", { name: "Go to citation" })).toHaveAccessibleDescription("in Opening -- note 1 of 3");
  await expect(rows(page).nth(2).getByRole("button", { name: "Go to citation" })).toHaveAccessibleDescription("in Opening -- note 3 of 3");

  // Single quote in a section has no number
  await seed(page, "Quote place three", [{ quote: SENTENCE, locator: "2" }]);
  await tab(page).click();
  await check(page).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).nth(0).locator(".quiet-note")).toHaveText("in Opening");
  await expect(rows(page).nth(0).getByRole("button", { name: "Go to citation" })).toHaveAccessibleDescription("in Opening");

  // APA project says "citation"
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    project.research.citationStyle = "apa";
    localStorage.setItem(key, JSON.stringify(project));
  });
  await page.reload();
  await page.getByText("Quote place three").first().click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await seed(page, "Quote place three", three);
  await tab(page).click();
  await check(page).click();
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).nth(2).locator(".quiet-note")).toHaveText("in Opening -- citation 3 of 3");
  await expect(rows(page).nth(2).getByRole("button", { name: "Go to citation" })).toHaveAccessibleDescription("in Opening -- citation 3 of 3");
});
