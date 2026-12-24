import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";

// RD-11 step 6, after X6 and I7: the export "Section headings" switch and the Read page are gone, but older projects
// still hold the switch's value. A stored value of off, or of on, leaves every export as it was with none.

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
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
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

/** X6: no control writes this value any more, so it is put into the stored project, as an older version left it. */
async function storeExportHeadings(page: Page, on: boolean) {
  await page.evaluate((value) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.documentSettings.sectionHeadings = value;
    localStorage.setItem(key, JSON.stringify(p));
  }, on);
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
  expect(await storedExport(page), "the stored value is still there").toBe(String(on));
}

const titleLines = (plain: string) => SECTIONS.filter((s) => plain.includes(`${s.title}\n${"-".repeat(s.title.length)}`)).length;

test("Section headings: the stored export value changes no export", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "Headings matrix");
  await seed(page);
  expect(await storedExport(page), "a seeded project has no stored export setting").toBe("absent");
  const first = await exportAll(page);
  expect(first.markdown, "the first Markdown has the heading typed in a section").toContain("## Field notes");
  expect(titleLines(first.plain), "Plain text never holds a section's name").toBe(0);
  expect(first.word, "the Word file never holds a section's name").not.toContain("Empty section");
  for (const on of [false, true]) {
    await storeExportHeadings(page, on);
    const now = await exportAll(page);
    expect(now.markdown, `Markdown, stored ${on}`).toBe(first.markdown);
    expect(now.plain, `Plain text, stored ${on}`).toBe(first.plain);
    expect(now.word, `Word document.xml, stored ${on}`).toBe(first.word);
  }
});
