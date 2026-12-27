import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { openPreview, savedPdfText } from "./helpers/previewPdf";
import { chooseCitationStyle } from "./helpers/research";
import { stored as savedProject, wordZip } from "./helpers/saved";
import { pressAppUndo } from "./helpers/tab";

// AP-24: switching a Chicago project to APA 7 in Research's Citations and notes block moves each in-text citation
// before its punctuation in the text itself ("matter (cite)."), after a safety snapshot; one Undo takes the whole switch
// back; switching back to Chicago restores the original text. The paper has a bold full stop, a full stop inside a
// closing quote mark, a question mark, an ellipsis, a cluster of two citations and one numbered note.

type Json = unknown;
type Stored = {
  revision: number;
  updatedAt: string;
  research: { citationStyle?: string; footnotes: { id: string; apaMove?: Json }[] };
  entries: { id: string; title: string; content: Json; contentRevision?: number }[];
} & Record<string, Json>;

/** Puts the test paper into the open project's saved copy and reloads (as tests/ap-switch.spec.ts does). */
async function seed(page: Page, style?: "apa") {
  await page.evaluate((style) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const text = (value: string) => ({ type: "text", text: value });
    const bold = (value: string) => ({ type: "text", text: value, marks: [{ type: "bold" }] });
    const mark = (id: string) => ({ type: "footnoteReference", attrs: { id } });
    const paragraph = (...content: { text?: string }[]) => ({ type: "paragraph", content });
    const blocks = [
      paragraph(text("Tide pools matter"), bold("."), mark("fn-a")),
      paragraph(text("She called it “home.”"), mark("fn-b")),
      paragraph(text("Is it true?"), mark("fn-c")),
      paragraph(text("And so on..."), mark("fn-d")),
      paragraph(text("Kelp shelters fish."), mark("fn-e"), mark("fn-f")),
      paragraph(text("Free notes stay numbered."), mark("fn-free")),
    ];
    const intro = project.entries.find((e: { title: string }) => e.title === "Introduction");
    intro.content = { type: "doc", content: blocks };
    intro.text = blocks.map((b) => b.content.map((n) => n.text ?? "").join("")).join("\n");
    project.research = {
      sources: [
        { id: "src-okafor", kind: "book", title: "Coastal Methods", authors: ["Tunde Okafor"], publisher: "Harbor Press", year: "2019" },
        { id: "src-adler", kind: "book", title: "Kelp Forests", authors: ["Ada Adler"], publisher: "Reef Books", year: "2021" },
      ],
      notes: [],
      footnotes: [
        { id: "fn-a", text: "", sourceId: "src-okafor", locator: "42" },
        { id: "fn-b", text: "", sourceId: "src-adler" },
        { id: "fn-c", text: "", sourceId: "src-okafor", locator: "3" },
        { id: "fn-d", text: "", sourceId: "src-adler", locator: "9" },
        { id: "fn-e", text: "", sourceId: "src-adler", locator: "5" },
        { id: "fn-f", text: "", sourceId: "src-okafor", locator: "6" },
        { id: "fn-free", text: "A note with only words." },
      ],
      ...(style ? { citationStyle: style } : {}),
    };
    localStorage.setItem(key, JSON.stringify(project));
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", project.id);
    localStorage.setItem("personal-word.prose-check", "false");
  }, style);
  await page.reload();
  await expect(editorOf(page)).toBeVisible();
}

const stored = (page: Page) => savedProject<Stored>(page);

const side = (page: Page) => page.getByRole("complementary", { name: "Project sidebar" });
const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const intro = (project: Stored) => project.entries.find((e) => e.title === "Introduction")!;

async function openIntroduction(page: Page) {
  await side(page).getByRole("button", { name: "Introduction", exact: true }).first().click();
  await expect(editorOf(page)).toContainText("Tide pools matter");
}

async function wordDocument(page: Page) {
  return (await (await wordZip(page)).file("word/document.xml")!.async("string"))
    .replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"');
}

async function readText(page: Page) {
  await openPreview(page);
  const text = (await savedPdfText(page)).replace(/\s+/g, " ").replace(/\s+([.,;:?!])/g, "$1");
  await openIntroduction(page);
  return text;
}

/** A made-up Cmd+Z on a sidebar row: the project's own Undo, not the editor's. */
async function projectUndo(page: Page) {
  await side(page).locator(".entry-main", { hasText: "Introduction" }).first().focus();
  await pressAppUndo(page);
}

/** The saved project without the save counter, the saved-at stamps and the content revisions the save boundary bumps (ruling 58). */
function stable(project: Stored): Json {
  const { revision: _r, ...rest } = project;
  return JSON.parse(JSON.stringify(rest), (key, value) => (["updatedAt", "contentRevision", "entryRevision"].includes(key) ? undefined : value));
}

test("switching to APA moves each citation before its punctuation; Undo, PDF preview, Word, the snapshot and the way back", async ({ page }) => {
  // What APA printed before AP-24, on the same paper with the style set and the text unmoved.
  await create(page, "Switch move", "Chicago");
  await seed(page, "apa");
  await openIntroduction(page);
  const wordUnmoved = await wordDocument(page);
  const readUnmoved = await readText(page);

  await seed(page);
  await openIntroduction(page);
  const original = await stored(page);
  expect(original.research.citationStyle).toBeUndefined();
  await page.setViewportSize({ width: 1600, height: 900 });

  await chooseCitationStyle(page, "APA 7");
  await expect.poll(async () => (await stored(page)).research.citationStyle).toBe("apa");

  // The editor reads "matter (cite)." with the punctuation after; ? and the ellipsis keep the citation after them.
  const editor = editorOf(page);
  await expect(editor).toContainText("Tide pools matter (Okafor, 2019, p. 42).", { timeout: 10000 });
  await expect(editor).toContainText("She called it “home” (Adler, 2021).");
  await expect(editor).toContainText("Kelp shelters fish (Adler, 2021, p. 5; Okafor, 2019, p. 6).");
  // FX-10: the editor draws one space before a citation that follows "?" or "..." directly (drawn only, not saved).
  await expect(editor).toContainText("Is it true? (Okafor, 2019, p. 3)");
  await expect(editor).toContainText("And so on... (Adler, 2021, p. 9)");
  await expect(editor).toContainText("Free notes stay numbered.1");
  await expect(editor.locator("strong")).toHaveText(".");
  const switched = await stored(page);
  expect(switched.research.footnotes.filter((n) => n.apaMove).map((n) => n.id)).toEqual(["fn-a", "fn-b", "fn-e", "fn-f"]);

  // Word and the PDF preview print the same text before and after the move.
  const wordMoved = await wordDocument(page);
  expect(wordMoved).toContain("Tide pools matter (Okafor, 2019, p. 42).");
  expect(wordMoved.replace("Switch move", "")).toBe(wordUnmoved.replace("Switch move", ""));
  const readMoved = await readText(page);
  console.log(`AP-24 PDF before the move: ${readUnmoved}\nAP-24 PDF after the move: ${readMoved}`);
  expect(readMoved).toContain("Tide pools matter (Okafor, 2019, p. 42).");
  expect(readMoved).toContain("Kelp shelters fish (Adler, 2021, p. 5; Okafor, 2019, p. 6).");

  // One Undo restores the text and the style together.
  await projectUndo(page);
  await expect.poll(async () => (await stored(page)).research.citationStyle).toBeUndefined();
  await expect.poll(async () => stable(await stored(page))).toEqual(stable(original));
  await expect(editor).toContainText("Tide pools matter.");

  // Switch again, then back to Chicago: the original text, with no move record left.
  await chooseCitationStyle(page, "APA 7");
  await expect(editor).toContainText("Tide pools matter (Okafor, 2019, p. 42).", { timeout: 10000 });
  await chooseCitationStyle(page, "Chicago");
  await expect.poll(async () => (await stored(page)).research.citationStyle).toBeUndefined();
  await expect.poll(async () => stable(await stored(page))).toEqual(stable(original));
  await expect(editor).toContainText("Tide pools matter.");

  // A snapshot was taken before each switch that moved something.
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await expect(page.locator(".versions").getByRole("button", { name: /Before switching citation style/ }).first()).toBeVisible();
});

// AP-24b: when the safety snapshot cannot be saved the switch ends, the style and the text stay as they were, and one
// plain notice says so. The failure is made in this spec only (the preview's snapshot write throws).
test("a snapshot that cannot be saved: a notice, the style still Chicago, the text unchanged", async ({ page }) => {
  await create(page, "Switch snapshot fails", "Chicago");
  await seed(page);
  await openIntroduction(page);
  const before = await stored(page);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.includes("snapshots.")) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await page.setViewportSize({ width: 1280, height: 900 });

  await chooseCitationStyle(page, "APA 7", "Chicago");
  const notice = page.locator(".notice");
  await expect(notice).toContainText("Could not save a snapshot -- the citation style was not changed.");
  await expect(notice).not.toContainText("Snapshot “Before switching citation style” saved");

  await expect(editorOf(page)).toContainText("Tide pools matter.");
  await expect(editorOf(page)).not.toContainText("(Okafor, 2019, p. 42)");
  const after = await stored(page);
  expect(after.research.citationStyle).toBeUndefined();
  expect(intro(after).content).toEqual(intro(before).content);
});
