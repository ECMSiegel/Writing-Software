import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { textPdf } from "../src/research/pdf/testPdfs";
import { seedSections } from "./helpers/sectionScroll";

// Card B6: what is done in Research (sources, notes, PDFs, highlights, imports, citations) is a step of Undo.

const PRE = "folio.preview.project.";
const para = (value: string) => ({ type: "paragraph", content: [{ type: "text", text: value }] });
const LONG = "First long paragraph of the quotation, kept whole.\n\nSecond paragraph of the same quotation.";
const book = { id: "s1", kind: "book", title: "Coastal Methods", authors: ["Ada Okafor"], year: "2019" };
const RESEARCH = {
  sources: [book],
  notes: [
    { id: "q1", kind: "quote", text: "with a source", sourceId: "s1", locator: "4" },
    { id: "n1", kind: "personal", text: "A loose thought" },
    { id: "q3", kind: "quote", text: LONG, sourceId: "s1" },
  ],
  footnotes: [],
};

const writing = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const panel = (page: Page) => page.locator(".research-panel");
const card = (page: Page) => page.locator(".citation-card");
const researchHeading = (page: Page) => page.locator(".group-title").filter({ hasText: /^Research$/ });
const markers = (page: Page) => writing(page).locator("[data-footnote-id]");
const doiBox = (page: Page) => page.getByRole("textbox", { name: "DOI, ISBN, or web address" });
const sourceRow = (page: Page, title: string) => page.locator(".source-item").filter({ hasText: title });
const tab = (page: Page, name: string) => page.locator(".research-tabs").getByRole("button", { name, exact: true }).click();

/** The saved project's research and writing: what a step must give back. Footnote marks read as [mark]. */
const saved = (page: Page) =>
  page.evaluate((prefix) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith(prefix))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const read = (node: any): string =>
      node.type === "text" ? node.text : node.type === "footnoteReference" ? "[mark]" : (node.content ?? []).map(read).join("") + (node.type === "paragraph" ? "¶" : "");
    const r = p.research ?? {};
    return {
      text: p.entries.filter((e: any) => e.kind === "section").map((e: any) => read(e.content)).join("|"),
      sources: r.sources ?? [],
      notes: r.notes ?? [],
      footnotes: (r.footnotes ?? []).map(({ id: _id, ...rest }: any) => rest),
      pdfs: r.pdfs ?? [],
      highlights: r.highlights ?? [],
    };
  }, PRE);
type Saved = Awaited<ReturnType<typeof saved>>;
const becomes = (page: Page, want: Saved) => expect.poll(() => saved(page)).toEqual(want);
const settled = async (page: Page) => {
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  return saved(page);
};

/** One section saying `text`, with `research`; the Research panel is closed. */
async function start(page: Page, { text = "Start.", blocks, research = RESEARCH as object, floating = false, width = 1600, count = 1, scroll } = {} as
  { text?: string; blocks?: unknown[]; research?: object; floating?: boolean; width?: number; count?: number; scroll?: boolean }) {
  await page.setViewportSize({ width, height: 950 });
  if (floating) await page.addInitScript(() => localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating: true })));
  await seedSections(page, { count, scroll, blocks: () => blocks ?? [para(text)] });
  await page.evaluate(([prefix, research]) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith(prefix as string))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.research = research;
    localStorage.setItem(key, JSON.stringify(p));
  }, [PRE, research] as const);
  await page.reload();
  await expect(page.getByRole("textbox", { name: /^Writing editor/ }).first()).toBeVisible();
}

/** The keyboard into the writing, the caret at `pos` (the end by default). */
const caretAt = (page: Page, pos: number | "end" = "end") => page.evaluate((pos) => {
  const editor = (document.querySelector(".ProseMirror") as any).editor;
  editor.view.focus();
  editor.commands.focus(pos);
}, pos);
/** Types one letter at the end of the writing. */
async function letter(page: Page) {
  await caretAt(page);
  await page.keyboard.press("x");
  await expect(writing(page)).toContainText("x");
}
/** From outside a text field, which keeps its own undo. */
async function press(page: Page, key: "ControlOrMeta+z" | "ControlOrMeta+Shift+z") {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press(key);
}
const undo = (page: Page) => press(page, "ControlOrMeta+z");
const redo = (page: Page) => press(page, "ControlOrMeta+Shift+z");

/** One press takes `act` back whole, one brings it back whole, and what is left after undo is what is saved. */
async function oneStep(page: Page, act: () => Promise<void>, changed: (now: Saved) => unknown) {
  const before = await settled(page);
  await act();
  await expect.poll(async () => changed(await saved(page))).toBeTruthy();
  const after = await settled(page);
  await undo(page);
  await becomes(page, before);
  await redo(page);
  await becomes(page, after);
  await undo(page);
  await becomes(page, before);
  await page.reload();
  await expect(writing(page)).toBeVisible();
  await becomes(page, before);
}

async function openSources(page: Page) {
  await researchHeading(page).click();
  await expect(panel(page)).toBeVisible();
  await tab(page, "Sources");
}
async function openRow(page: Page, title: string) {
  const row = sourceRow(page, title);
  await row.locator("button.source-toggle.row").click();
  return row;
}

test("Cite here from a source row is one step, and the letter typed before it stays", async ({ page }) => {
  await start(page);
  await openSources(page);
  const row = await openRow(page, "Coastal Methods");
  await letter(page);
  await oneStep(page, () => row.getByRole("button", { name: "Cite here", exact: true }).click(), (now) => now.footnotes.length === 1 && now.text.includes("[mark]"));
  expect((await saved(page)).text).toContain("Start.x");
});

test("Cite here from the citation card, with a blank source, is one step", async ({ page }) => {
  await start(page, { floating: true, width: 2560 });
  await letter(page);
  await researchHeading(page).click();
  await card(page).getByRole("button", { name: "Enter manually" }).click();
  await oneStep(page, () => card(page).getByRole("button", { name: "Cite here", exact: true }).click(),
    (now) => now.footnotes.length === 1 && now.sources.length === 2 && now.text.includes("[mark]"));
  expect((await saved(page)).text).toContain("Start.x");
});

for (const [where, setup, quote] of [
  ["plain text", { text: "Start." }, "q1"],
  ["just after a closing quotation mark", { text: "She said “yes”" }, "q1"],
  // A long quotation inside a block quotation goes after it: the other of the two chains.
  ["a block quotation", { blocks: [{ type: "blockquote", content: [para("Quoted.")] }, para("Start.")] }, "q3"],
] as const) test(`Insert quote, caret in ${where}, is one step, and the letter typed before it stays`, async ({ page }) => {
  await start(page, setup as never);
  await openSources(page);
  await openRow(page, "Coastal Methods");
  if (quote === "q3") {
    await caretAt(page, 8);
    await page.keyboard.press("x");
  } else await letter(page);
  await oneStep(page, () => page.locator(`.linked-item:has([data-research-id="${quote}"])`).getByRole("button", { name: "Insert quote + cite" }).click(),
    (now) => now.footnotes.length === 1 && now.text.includes("[mark]"));
  expect((await saved(page)).text).toContain("x");
});

test("an Insert quote or a Cite here the editor refuses leaves no record", async ({ page }) => {
  await start(page);
  await openSources(page);
  const row = await openRow(page, "Coastal Methods");
  const before = await settled(page);
  await page.evaluate(() => {
    const editor = (document.querySelector(".ProseMirror") as any).editor;
    const Plugin = editor.state.plugins[0].constructor;
    editor.registerPlugin(new Plugin({ filterTransaction: (tr: any) => !tr.docChanged }));
  });
  await row.getByRole("button", { name: "Cite here", exact: true }).click();
  await row.getByRole("button", { name: "Insert quote + cite" }).first().click();
  await page.waitForTimeout(400);
  expect(await settled(page)).toEqual(before);
});

test("adding a note, and deleting a note or a quote, are steps", async ({ page }) => {
  await start(page);
  await researchHeading(page).click();
  await tab(page, "Notes");
  await oneStep(page, () => panel(page).getByRole("button", { name: "Delete note" }).click(), (now) => now.notes.length === 2);
  await researchHeading(page).click();
  await tab(page, "Notes");
  await oneStep(page, () => panel(page).getByRole("button", { name: "Add note", exact: true }).click(), (now) => now.notes.length === 4);
  await openSources(page);
  await openRow(page, "Coastal Methods");
  await oneStep(page, () => panel(page).getByRole("button", { name: "Delete quote" }).first().click(), (now) => now.notes.length === 2);
});

test("adding a source by hand is one step, and so is removing one", async ({ page }) => {
  await start(page, { research: { sources: [book], notes: [], footnotes: [] } });
  await openSources(page);
  await oneStep(page, async () => {
    await page.getByRole("button", { name: "Enter manually" }).click();
    await page.getByLabel("Title", { exact: true }).fill("Tides");
  }, (now) => now.sources.length === 2);
  await openSources(page);
  const row = await openRow(page, "Coastal Methods");
  await oneStep(page, () => row.getByRole("button", { name: "Delete source" }).click(), (now) => now.sources.length === 0);
});

const pdfFile = async (name: string, line: string) => ({ name, mimeType: "application/pdf", buffer: Buffer.from(await textPdf([[line]])) });

test("Upload PDF, then Remove PDF, are steps", async ({ page }) => {
  await start(page);
  await openSources(page);
  const file = await pdfFile("loose.pdf", "Loose");
  await oneStep(page, () => page.locator('input[type="file"][aria-label="PDF file"]').setInputFiles(file), (now) => now.pdfs.length === 1);
});

test("attaching a PDF to a source is one step", async ({ page }) => {
  await start(page);
  await openSources(page);
  const row = await openRow(page, "Coastal Methods");
  const file = await pdfFile("attached.pdf", "Attached");
  await oneStep(page, () => row.locator('.source-pdf-field input[type="file"]').setInputFiles(file), (now) => !!now.sources[0].pdf);
});

test("a PDF that brings its title is attached and filled in as one step, however slow it is to store", async ({ page }) => {
  await start(page, { research: { sources: [{ id: "s2", kind: "book", title: "", authors: [] }], notes: [], footnotes: [] } });
  await openSources(page);
  const row = page.locator(".source-item").first();
  await row.locator("button.source-toggle.row").click();
  const pdf = await PDFDocument.create();
  pdf.addPage();
  pdf.setTitle("Titled Inside");
  const file = { name: "titled.pdf", mimeType: "application/pdf", buffer: Buffer.from(await pdf.save()) };
  // The details are read from the first reading of the file; the second, for storing it, takes over a second.
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer;
    let readings = 0;
    File.prototype.arrayBuffer = async function () {
      if (this.name === "titled.pdf" && ++readings % 2 === 0) await new Promise((resolve) => setTimeout(resolve, 1500));
      return read.call(this);
    };
  });
  const before = await settled(page);
  await row.locator('.source-pdf-field input[type="file"]').setInputFiles(file);
  await expect.poll(async () => (await saved(page)).sources[0].pdf?.name).toBe("titled.pdf");
  expect((await saved(page)).sources[0].title).toBe("Titled Inside");
  await undo(page);
  await becomes(page, before);
});

/** The stored file opens: the pane draws its page. */
async function opens(page: Page) {
  await openSources(page);
  const row = sourceRow(page, "Coastal Methods");
  if (!(await row.locator("details.source-more").isVisible())) await row.locator("button.source-toggle.row").click();
  await row.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await row.getByRole("button", { name: "Open beside" }).click();
  await expect(page.locator('[role="region"][aria-label="PDF: kept.pdf"] .pdf-page')).toHaveCount(1);
}

test("the stored file is still there when Undo or Redo brings its record back", async ({ page }) => {
  await start(page, { width: 2560 });
  await openSources(page);
  const row = await openRow(page, "Coastal Methods");
  await row.locator('.source-pdf-field input[type="file"]').setInputFiles(await pdfFile("kept.pdf", "Kept"));
  await expect.poll(async () => !!(await saved(page)).sources[0].pdf).toBe(true);
  await settled(page);
  await undo(page);
  await expect.poll(async () => !!(await saved(page)).sources[0].pdf).toBe(false);
  await settled(page);
  await redo(page);
  await settled(page);
  await row.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await row.getByRole("button", { name: "Remove PDF" }).click();
  await expect.poll(async () => !!(await saved(page)).sources[0].pdf).toBe(false);
  await settled(page);
  await undo(page);
  await expect.poll(async () => !!(await saved(page)).sources[0].pdf).toBe(true);
  await opens(page);
});

test("undoing a Cite here brings the card back to where it was, and Redo to the citation", async ({ page }) => {
  await start(page, { floating: true, width: 2560 });
  await researchHeading(page).click();
  await card(page).getByRole("button", { name: "Enter manually" }).click();
  await card(page).getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(card(page)).toHaveAttribute("data-stage", "cited");
  await expect(markers(page)).toHaveCount(1);
  await expect(card(page).getByLabel("Page", { exact: true })).toBeFocused(); // a frame later: before it the press below would land there
  await undo(page);
  await expect(card(page).getByRole("button", { name: "Enter manually" })).toBeVisible();
  await expect(card(page)).toHaveAttribute("aria-label", "Add a citation");
  await redo(page);
  await expect(card(page)).toHaveAttribute("data-stage", "cited");
  await expect(card(page).getByRole("button", { name: "Done" })).toBeVisible();
});

test("a highlight is a step, and so is taking it away", async ({ page }) => {
  const LINE = "The interpretation of historical documents matters.";
  await start(page, { width: 2560 });
  await openSources(page);
  const row = await openRow(page, "Coastal Methods");
  await row.locator('.source-pdf-field input[type="file"]').setInputFiles(await pdfFile("marks.pdf", LINE));
  await expect.poll(async () => !!(await saved(page)).sources[0].pdf).toBe(true);
  await row.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await row.getByRole("button", { name: "Open beside" }).click();
  const line = page.locator(".textLayer span").filter({ hasText: LINE }).first();
  const controls = page.getByRole("navigation", { name: "PDF controls" });
  const before = await settled(page);
  await line.click({ clickCount: 3 });
  await controls.getByRole("button", { name: "Highlight", exact: true }).click();
  await expect.poll(async () => (await saved(page)).highlights.length).toBe(1);
  const after = await settled(page);
  await undo(page);
  await becomes(page, before);
  await redo(page);
  await becomes(page, after);
  await line.click();
  await controls.getByRole("button", { name: "Remove highlight", exact: true }).click();
  await becomes(page, before);
  await undo(page);
  await becomes(page, after);
});

test("importing a BibTeX file is one step", async ({ page }) => {
  await start(page);
  await openSources(page);
  const bib = "@book{a, title={Harbour Lights}, author={Reyes, Omar}, year={2001}}\n@book{b, title={Salt Roads}, author={Smith, Jane}, year={2002}}\n";
  await oneStep(page, async () => {
    await page.locator('input[type="file"][accept*=".bib"]').setInputFiles({ name: "two.bib", mimeType: "text/x-bibtex", buffer: Buffer.from(bib) });
    await page.getByRole("dialog", { name: "Import sources" }).getByRole("button", { name: "Add sources" }).click();
  }, (now) => now.sources.length === 3);
});

const crossref = (page: Page, delay: () => Promise<void> = async () => {}) =>
  page.route("https://api.crossref.org/works/**", async (route) => {
    await delay();
    await route.fulfill({
      status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ status: "ok", message: { type: "journal-article", DOI: "10.1234/example", title: ["Late Arrival"], author: [{ given: "Jane", family: "Smith" }], issued: { "date-parts": [[2024]] } } }),
    });
  });

test("a lookup that ends after the panel closed still arrives, as one step, and takes back nothing made since", async ({ page }) => {
  let release = () => {};
  await crossref(page, () => new Promise<void>((resolve) => { release = resolve; }));
  await start(page);
  await openSources(page);
  await doiBox(page).fill("10.1234/example");
  const asked = page.waitForRequest("https://api.crossref.org/works/**");
  await doiBox(page).press("Enter");
  await asked;
  await page.getByRole("button", { name: "Close research" }).click();
  await letter(page);
  const before = await settled(page);
  release();
  await expect.poll(async () => (await saved(page)).sources.map((s: any) => s.title)).toEqual(["Coastal Methods", "Late Arrival"]);
  expect((await saved(page)).text).toBe(before.text);
  await undo(page);
  await becomes(page, before);
});

test("a DOI typed in the citation card is still there when a narrower window puts the panel in its place, and back", async ({ page }) => {
  await start(page, { floating: true, width: 2560 });
  await researchHeading(page).click();
  await card(page).getByLabel("DOI, ISBN or web address").fill("10.1234/kept");
  await page.setViewportSize({ width: 1100, height: 950 });
  await expect(doiBox(page)).toHaveValue("10.1234/kept");
  await page.setViewportSize({ width: 2560, height: 950 });
  await expect(card(page).getByLabel("DOI, ISBN or web address")).toHaveValue("10.1234/kept");
  // Closed by the writer, it is gone.
  await page.getByRole("button", { name: "Close citation card" }).click();
  await expect(card(page)).toHaveCount(0);
  await researchHeading(page).click();
  await expect(card(page).getByLabel("DOI, ISBN or web address")).toHaveValue("");
});

test("a citation card that turns up in a wider window leaves the keyboard in the text", async ({ page }) => {
  await start(page, { floating: true, width: 1200 });
  await researchHeading(page).click();
  await expect(panel(page)).toBeVisible();
  await writing(page).click();
  await caretAt(page);
  await page.keyboard.type("one");
  await page.setViewportSize({ width: 2560, height: 950 });
  await expect(card(page)).toBeVisible();
  await page.waitForTimeout(500);
  await page.keyboard.type("two");
  await expect(writing(page)).toContainText("Start.onetwo");
  await expect(card(page).getByLabel("DOI, ISBN or web address")).toHaveValue("");
});

test("asked for, the citation card still takes the keyboard", async ({ page }) => {
  await start(page, { floating: true, width: 2560 });
  await writing(page).click();
  await researchHeading(page).click();
  await expect(card(page).getByLabel("DOI, ISBN or web address")).toBeFocused();
});

test("a web page and its saved copy are one step, however slow the copy is to keep", async ({ page }) => {
  await page.route("https://example.test/slow", (route) => route.fulfill({
    status: 200, contentType: "text/html; charset=utf-8", headers: { "access-control-allow-origin": "*" },
    body: "<html><head><title>Slow page</title></head><body><p>Words.</p></body></html>",
  }));
  await start(page);
  await openSources(page);
  // A saved page is named by its SHA-256, made once the source stands: the first one takes over a second.
  await page.evaluate(() => {
    const digest = crypto.subtle.digest;
    crypto.subtle.digest = async function (...args) {
      crypto.subtle.digest = digest;
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return digest.apply(this, args);
    };
  });
  await oneStep(page, async () => {
    await doiBox(page).fill("https://example.test/slow");
    await doiBox(page).press("Enter");
    await expect(page.locator(".research-status")).toContainText("saved a copy");
  }, (now) => !!now.sources[1]?.snapshot);
});

test("two lookups one right after the other are two steps", async ({ page }) => {
  await crossref(page);
  await start(page);
  await openSources(page);
  for (const [n, doi] of ["10.1234/one", "10.1234/two"].entries()) {
    await doiBox(page).fill(doi);
    await doiBox(page).press("Enter");
    await expect(page.locator(".source-item")).toHaveCount(n + 2);
  }
  await undo(page);
  await expect.poll(async () => (await saved(page)).sources.length).toBe(2);
});

test("removing a PDF right after typing in its source is a step of its own", async ({ page }) => {
  await start(page, { research: { sources: [{ ...book, pdf: { assetId: "a".repeat(64), name: "old.pdf", byteLength: 9 } }], notes: [], footnotes: [] } });
  await openSources(page);
  const row = await openRow(page, "Coastal Methods");
  await row.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await page.getByLabel("Title", { exact: true }).fill("Coastal Methods, revised");
  await row.getByRole("button", { name: "Remove PDF" }).click();
  await expect.poll(async () => !!(await saved(page)).sources[0].pdf).toBe(false);
  await undo(page);
  await expect.poll(async () => !!(await saved(page)).sources[0].pdf).toBe(true);
  expect((await saved(page)).sources[0].title).toBe("Coastal Methods, revised");
});

test("undoing a source made in the card brings the card back to its start", async ({ page }) => {
  await crossref(page);
  await start(page, { floating: true, width: 2560 });
  await researchHeading(page).click();
  await card(page).getByLabel("DOI, ISBN or web address").fill("10.1234/example");
  await card(page).getByRole("button", { name: "Look up", exact: true }).click();
  await expect(card(page).getByRole("button", { name: "Cite here", exact: true })).toBeVisible();
  await undo(page);
  await expect(card(page).getByRole("button", { name: "Enter manually" })).toBeVisible();
  await redo(page);
  await expect(card(page).getByRole("button", { name: "Cite here", exact: true })).toBeVisible();
});

test("asked for from a page of its own, the citation card takes the keyboard once the text is back", async ({ page }) => {
  await start(page, { floating: true, width: 2560 });
  await page.locator(".sidebar").getByRole("button", { name: "Bibliography", exact: true }).click();
  await expect(writing(page)).toHaveCount(0);
  await researchHeading(page).click();
  await expect(card(page).getByLabel("DOI, ISBN or web address")).toBeFocused();
});

for (const scroll of [false, true]) test(`Cite here with ${scroll ? "Scroll through sections on" : "two panes open"} goes where the caret is, and the toolbar's Undo takes both back`, async ({ page }) => {
  await start(page, { count: 2, scroll, width: 2200 });
  if (!scroll) await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2/ }).click({ modifiers: ["ControlOrMeta"] });
  const editors = page.getByRole("textbox", { name: /^Writing editor/ });
  await expect(editors).toHaveCount(2);
  await openSources(page);
  const row = await openRow(page, "Coastal Methods");
  await editors.nth(1).click();
  await page.keyboard.press("End");
  await page.keyboard.press("x");
  await expect(editors.nth(1)).toContainText("x");
  const before = await settled(page);
  for (const name of ["Cite here", "Insert quote + cite"]) {
    await row.getByRole("button", { name, exact: true }).first().click();
    await expect.poll(async () => (await saved(page)).footnotes.length).toBe(1);
    expect((await saved(page)).text).toMatch(/^Start\.¶\|Start\.x.*\[mark\]/);
    await page.locator(".format-bar").getByRole("button", { name: "Undo", exact: true }).click();
    await becomes(page, before);
  }
});
