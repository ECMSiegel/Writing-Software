import { expect, test, type Locator, type Page } from "@playwright/test";
import JSZip from "jszip";
import { closeSettings, openSettings } from "./helpers/settings";

// RD-11 step 6: the two "Section headings" settings stay independent, through the real controls.
// (a) Read's setting off leaves every export as it was; (b) Export's setting off leaves the Read paper as it was,
// and only Read's own "Export plain text" follows it; (c) absent and explicitly on export the same bytes.

async function create(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

type Node = Record<string, unknown>;
const text = (value: string): Node => ({ type: "text", text: value });
const para = (...content: Node[]): Node => ({ type: "paragraph", ...(content.length ? { content } : {}) });
const heading = (level: number, value: string): Node => ({ type: "heading", attrs: { level }, content: [text(value)] });

/** Project (A) of the unit matrix, in the shape the app stores: no title page, contents on, an authored heading, a
 *  cited footnote, a section whose heading and first line read its title, a second section with the same title and an
 *  empty section. `text` is what each section's stored plain text holds. */
const SECTIONS: { title: string; blocks: Node[]; text: string }[] = [
  {
    title: "Opening",
    blocks: [heading(1, "Synthetic export QA"), para(text("Opening words with a note."), { type: "footnoteReference", attrs: { id: "fn-1" } })],
    text: "Synthetic export QA\nOpening words with a note.",
  },
  {
    title: "Field notes",
    blocks: [heading(1, "Field notes"), para(text("Field notes")), para(text("Body text under the field notes."))],
    text: "Field notes\nField notes\nBody text under the field notes.",
  },
  { title: "Field notes", blocks: [para(text("A second section with the same title."))], text: "A second section with the same title." },
  { title: "Empty section", blocks: [para()], text: "" },
];

async function seed(page: Page) {
  await page.evaluate((sections) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const base = p.entries.find((e: { kind: string }) => e.kind === "section");
    p.entries = sections.map((s) => ({ ...base, id: crypto.randomUUID(), title: s.title, content: { type: "doc", content: s.blocks }, text: s.text }));
    p.order = p.entries.map((e: { id: string }) => e.id);
    p.documentSettings = { ...(p.documentSettings ?? {}), toc: true, bibliography: true };
    delete p.documentSettings.sectionHeadings;
    p.research = {
      sources: [{ id: "src-1", kind: "book", title: "A Book of Examples", authors: ["Jane Smith"], publisher: "Example Press", year: "2026" }],
      notes: [],
      footnotes: [{ id: "fn-1", text: "", sourceId: "src-1", locator: "42" }],
      autoShortNotes: true,
    };
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("folio.lastProject", p.id);
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("personal-word.prose-check", "false");
  }, SECTIONS);
  await page.reload();
  await expect(page.getByRole("button", { name: "Read manuscript", exact: true })).toBeVisible();
}

/** The export setting as stored in the project: undefined (absent), true or false. */
const storedExport = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const value = JSON.parse(localStorage.getItem(key)!).documentSettings?.sectionHeadings;
    return value === undefined ? "absent" : String(value);
  });

const exportButton = (page: Page) => page.locator(".topbar").getByRole("button", { name: "Export", exact: true });
const popover = (page: Page) => page.getByRole("menu", { name: "Export" });
async function openExport(page: Page) {
  if (!(await popover(page).isVisible())) await exportButton(page).click();
  await expect(popover(page)).toBeVisible();
}

async function bytes(page: Page, click: () => Promise<void>): Promise<Buffer> {
  const [download] = await Promise.all([page.waitForEvent("download"), click()]);
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

/** The docx library numbers bookmarks from a counter it keeps for the whole page session; renumber them in order
 *  of first use so two exports of one project compare equal when nothing else differs (as the unit matrix does). */
function renumberBookmarks(xml: string): string {
  const ids = new Map<string, string>();
  const id = (n: string) => ids.get(n) ?? (ids.set(n, String(ids.size + 1)), ids.get(n)!);
  return xml
    .replace(/(<w:bookmark(?:Start|End)\b[^>]*?w:id=")(\d+)"/g, (_, pre: string, n: string) => `${pre}${id(n)}"`)
    .replace(/_Toc(\d+)/g, (_, n: string) => `_Toc${id(n)}`);
}

type Exports = { markdown: string; plain: string; word: string };
/** Markdown, Plain text and Word from the Export popover; Word as its word/document.xml. */
async function exportAll(page: Page): Promise<Exports> {
  const item = (name: string) => async () => {
    await openExport(page);
    await popover(page).getByRole("menuitem", { name, exact: true }).click();
  };
  const markdown = (await bytes(page, item("Markdown"))).toString("utf8");
  const plain = (await bytes(page, item("Plain text"))).toString("utf8");
  const zip = await JSZip.loadAsync(await bytes(page, item("Word (.docx)")));
  const word = renumberBookmarks(await zip.file("word/document.xml")!.async("string"));
  if (await popover(page).isVisible()) await page.keyboard.press("Escape");
  return { markdown, plain, word };
}

async function setExportHeadings(page: Page, on: boolean) {
  // I1 (0.8.0): the Export popover has no Section headings tick; the same project setting is in Settings.
  const settings = await openSettings(page, "Writing");
  const box = settings.locator('[data-setting="export.sectionHeadings"]').getByRole("checkbox", { name: "Section headings" });
  if (on) await box.check();
  else await box.uncheck();
  await expect(box).toBeChecked({ checked: on });
  await closeSettings(page);
  await expect.poll(() => storedExport(page), "the export setting is saved").toBe(String(on));
}

const readBox = (read: Locator) => read.getByRole("checkbox", { name: "Section headings" });

async function openRead(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
  const read = page.locator(".manuscript-read");
  await expect(read).toBeVisible();
  return read;
}

/** Waits until Page view's sheet count holds still (pagination runs after layout), and returns it. */
async function settledSheets(read: Locator): Promise<number> {
  let last = -1;
  await expect
    .poll(async () => {
      const now = await read.locator(".page-sheet").count();
      const same = now === last && now > 0;
      last = now;
      return same;
    }, { intervals: [300, 300, 300, 300, 500, 500, 1000] })
    .toBe(true);
  return last;
}

const readPlainText = async (page: Page, read: Locator) =>
  (await bytes(page, () => read.getByRole("button", { name: /Export plain text/ }).click())).toString("utf8");

const titleLines = (plain: string) => SECTIONS.filter((s) => plain.includes(`${s.title}\n${"-".repeat(s.title.length)}`)).length;
const markdownHeadingCount = (markdown: string, title: string) =>
  markdown.split(/\r?\n/).filter((line) => line === `## ${title}`).length;

test("Section headings: Read's and Export's settings are independent; absent and on export the same bytes", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "Headings matrix");
  await seed(page);
  expect(await storedExport(page), "a seeded project has no stored export setting").toBe("absent");

  // (a) Read's setting off leaves the exports unchanged.
  const first = await exportAll(page);
  expect(first.markdown, "the first Markdown has the heading typed in a section").toContain("## Field notes");
  expect(titleLines(first.plain), "Plain text never holds a section's name").toBe(0);
  expect(first.word, "the Word file never holds a section's name").not.toContain("Empty section");
  let read = await openRead(page);
  await expect(readBox(read)).toBeChecked();
  await readBox(read).uncheck();
  // The middle: the paper has no section titles, and nothing was written to the project.
  await expect(read.locator("h2.read-title")).toHaveCount(0);
  expect(await storedExport(page), "Read's setting never writes the export one").toBe("absent");
  const readOff = await exportAll(page);
  expect(readOff.markdown, "Markdown, Read off").toBe(first.markdown);
  expect(readOff.plain, "Plain text, Read off").toBe(first.plain);
  expect(readOff.word, "Word document.xml, Read off").toBe(first.word);
  await readBox(read).check();
  await expect(read.locator("h2.read-title")).toHaveCount(SECTIONS.length);

  // (b) Export's setting off leaves the Read paper unchanged; Read's own download follows the export setting.
  const withTitles = SECTIONS.map((s) => `${s.title}\n\n${s.text}`).join("\n\n");
  const withoutTitles = SECTIONS.map((s) => s.text).join("\n\n");
  await expect.poll(() => read.locator(".page-sheet").count(), "Read opens in Page view").toBeGreaterThan(0);
  const sheets = await settledSheets(read);
  const readFirst = await readPlainText(page, read);
  expect(readFirst, "Read's download, export setting absent").toBe(withTitles);
  await setExportHeadings(page, false);
  // The middle: the paper still shows every title as a heading, on the same number of pages; Read's download and
  // Export's Plain text have no section-title line.
  read = page.locator(".manuscript-read");
  await expect(read.locator("h2.read-title")).toHaveText(SECTIONS.map((s) => s.title));
  expect(await settledSheets(read), "Read's page count with Export's setting off").toBe(sheets);
  expect(await readPlainText(page, read), "Read's download, export setting off").toBe(withoutTitles);
  const exportOff = await exportAll(page);
  expect(titleLines(exportOff.plain), "Export's Plain text with the export setting off").toBe(0);
  expect(markdownHeadingCount(exportOff.markdown, "Opening"), "the generated Opening title is gone").toBe(0);
  expect(markdownHeadingCount(exportOff.markdown, "Empty section"), "the generated empty-section title is gone").toBe(0);
  expect(markdownHeadingCount(exportOff.markdown, "Synthetic export QA"), "an authored heading survives").toBe(1);
  expect(markdownHeadingCount(exportOff.markdown, "Field notes"), "the authored heading matching its section title survives once").toBe(1);
  await setExportHeadings(page, true);
  expect(await readPlainText(page, read), "Read's download is back to the first bytes").toBe(readFirst);
  await expect(read.locator("h2.read-title")).toHaveText(SECTIONS.map((s) => s.title));
  expect(await settledSheets(read), "Read's page count back on").toBe(sheets);

  // (c) Absent against explicitly on: the stored value is now true, and the exports are (a)'s first ones.
  expect(await storedExport(page), "the export setting is stored as true").toBe("true");
  const explicitOn = await exportAll(page);
  expect(explicitOn.markdown, "Markdown, explicitly on").toBe(first.markdown);
  expect(explicitOn.plain, "Plain text, explicitly on").toBe(first.plain);
  expect(explicitOn.word, "Word document.xml, explicitly on").toBe(first.word);
});
