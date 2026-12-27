import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { showTuckedSidebar } from "./helpers/settings";
import { chooseCitationStyle } from "./helpers/research";
import { stored as savedProject, wordZip } from "./helpers/saved";

// AP-23, rewritten for AP-24: switching a project to APA and back loses nothing. A Chicago project with two sources, four
// source marks after full stops (two of them side by side, one of them a Chicago "short" note), one free note and one note
// that has both words and a source is read from the preview storage, switched to APA (the switch moves the in-text
// citations before their full stops; editor, Read, References page, Word export checked), switched back, and read again:
// the saved project is the same but its revisions. Deleting an in-text citation with Backspace behaves as it does under
// Chicago, and Undo brings it back. A citation added with Cite here under APA stays where it was put after switching back.

type Json = unknown;
type Stored = {
  revision: number;
  updatedAt: string;
  templateId?: string;
  research: { citationStyle?: string; sources: { id: string }[]; footnotes: { id: string; text: string; sourceId?: string; form?: string }[] };
  entries: { id: string; title: string; content: Json }[];
} & Record<string, Json>;

/** Puts the test paper into the open project's saved copy and reloads (as tests/pages-helpers.ts seedBlocks does). */
async function seed(page: Page) {
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const text = (value: string) => ({ type: "text", text: value });
    const mark = (id: string) => ({ type: "footnoteReference", attrs: { id } });
    const paragraph = (...content: unknown[]) => ({ type: "paragraph", content });
    const blocks = [
      paragraph(text("Tide pools matter."), mark("fn-c1")),
      paragraph(text("Kelp shelters fish."), mark("fn-c2"), mark("fn-c3")),
      paragraph(text("Free notes and sourced notes stay numbered."), mark("fn-free"), mark("fn-both")),
      paragraph(text("A repeat reads short under Chicago."), mark("fn-short")),
    ];
    const intro = project.entries.find((e: { title: string }) => e.title === "Introduction");
    intro.content = { type: "doc", content: blocks };
    intro.text = "Tide pools matter.\nKelp shelters fish.\nFree notes and sourced notes stay numbered.\nA repeat reads short under Chicago.";
    project.research = {
      sources: [
        { id: "src-okafor", kind: "book", title: "Coastal Methods", authors: ["Tunde Okafor"], publisher: "Harbor Press", year: "2019" },
        { id: "src-adler", kind: "book", title: "Kelp Forests", authors: ["Ada Adler"], publisher: "Reef Books", year: "2021" },
      ],
      notes: [],
      footnotes: [
        { id: "fn-c1", text: "", sourceId: "src-okafor", locator: "42" },
        { id: "fn-c2", text: "", sourceId: "src-adler" },
        { id: "fn-c3", text: "", sourceId: "src-okafor" },
        { id: "fn-free", text: "A note with only words." },
        { id: "fn-both", text: "See also the tidal survey.", sourceId: "src-adler", locator: "7" },
        { id: "fn-short", text: "", sourceId: "src-okafor", form: "short" },
      ],
    };
    localStorage.setItem(key, JSON.stringify(project));
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", project.id);
    localStorage.setItem("personal-word.prose-check", "false");
  });
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
}

const stored = (page: Page) => savedProject<Stored>(page);

const side = (page: Page) => page.getByRole("complementary", { name: "Project sidebar" });
const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });

async function openIntroduction(page: Page) {
  await showTuckedSidebar(page);
  await side(page).getByRole("button", { name: "Introduction", exact: true }).first().click();
  await expect(editorOf(page)).toContainText("Tide pools matter");
}

/** A real edit through the app, so the saved copy is the app's own before the first read. */
async function editConclusion(page: Page) {
  await side(page).getByRole("button", { name: "Conclusion", exact: true }).first().click();
  const editor = editorOf(page);
  await editor.click();
  await editor.pressSequentially("The end.");
  await expect.poll(async () => JSON.stringify((await stored(page)).entries.find((e) => e.title === "Conclusion")!.content)).toContain("The end.");
}

async function wordParts(page: Page) {
  const zip = await wordZip(page);
  const plain = async (name: string) =>
    (await zip.file(name)!.async("string"))
      .replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"');
  return { document: await plain("word/document.xml"), footnotes: await plain("word/footnotes.xml") };
}

test("Chicago -> APA -> Chicago: the saved project comes back the same, and APA shows in the editor, Read, References and Word", async ({ page }) => {
  await create(page, "Switch round trip", "Chicago");
  await seed(page);
  await editConclusion(page);
  await openIntroduction(page);
  const before = await stored(page);
  expect(before.research.citationStyle).toBeUndefined();
  expect(before.research.footnotes.find((n) => n.id === "fn-short")?.form).toBe("short");

  await chooseCitationStyle(page, "APA 7");
  await expect.poll(async () => (await stored(page)).research.citationStyle).toBe("apa");

  // The editor: citations in the sentence, the second mark of a merged pair empty, only the two notes numbered.
  const editor = editorOf(page);
  await expect(editor).toContainText("Tide pools matter (Okafor, 2019, p. 42).", { timeout: 10000 });
  await expect(editor).toContainText("Kelp shelters fish (Adler, 2021; Okafor, 2019).");
  await expect(editor).not.toContainText("(…)");
  await expect(editor.locator(".cite-inline")).toHaveCount(4);
  await expect(editor.locator("[data-footnote-id]:not(.cite-inline)")).toHaveText(["1", "2"]);

  // The References page lists both sources in APA order.
  await side(page).getByRole("button", { name: "References", exact: true }).click();
  await expect(page.getByRole("heading", { name: "References", level: 1 })).toBeVisible();
  const entries = page.locator(".bibliography-entries p, .bibliography-page > p");
  await expect(entries.first()).toContainText("Adler, A.", { timeout: 10000 });
  await expect(entries.nth(1)).toContainText("Okafor, T.");

  // Word: the heading References, the citation placed before the full stop, the merged parenthetical, both notes.
  const word = await wordParts(page);
  expect(word.document).toContain("References");
  expect(word.document).not.toContain("Bibliography");
  expect(word.document).toContain("Tide pools matter (Okafor, 2019, p. 42).");
  expect(word.document).toContain("Kelp shelters fish (Adler, 2021; Okafor, 2019).");
  expect(word.footnotes).toContain("A note with only words.");
  expect(word.footnotes).toContain("See also the tidal survey. (Adler, 2021, p. 7)");

  // Back to Chicago.
  await chooseCitationStyle(page, "Chicago");
  await expect.poll(async () => (await stored(page)).research.citationStyle).toBeUndefined();
  await expect(side(page).getByRole("button", { name: "Bibliography", exact: true })).toBeVisible();
  const after = await stored(page);
  expect(after.research.footnotes.find((n) => n.id === "fn-short")?.form).toBe("short");

  // Every saved value is the same. The save counter, the saved-at stamps and the content revisions (each moved section's,
  // and its comments' copy of it: the save boundary bumps them on every text change, ruling 58) are not writing.
  const stable = ({ revision: _r, updatedAt: _u, ...rest }: Stored): Json =>
    JSON.parse(JSON.stringify(rest), (key, value) => (key === "contentRevision" || key === "entryRevision" ? undefined : value));
  const stableBefore = stable(before);
  const stableAfter = stable(after);
  expect(stableAfter).toEqual(stableBefore);
});

for (const style of ["Chicago", "APA 7"] as const) {
  test(`${style}: Backspace removes the mark and keeps its record, Undo brings both back`, async ({ page }) => {
    await create(page, `Backspace ${style}`, "Chicago");
    await seed(page);
    await openIntroduction(page);
    if (style === "APA 7") await chooseCitationStyle(page, "APA 7");
    const editor = editorOf(page);
    if (style === "APA 7") await expect(editor).toContainText("(Okafor, 2019, p. 42)", { timeout: 10000 });
    const marks = editor.locator("[data-footnote-id]");
    const records = async () => (await stored(page)).research.footnotes.map((n) => n.id);
    await expect(marks).toHaveCount(6);
    const recordsBefore = await records();

    // The first paragraph ends with the mark of fn-c1 (under APA the switch put the full stop after it).
    // CI-2a: a click to the right of the short first line puts the caret at its end. (Playwright's End on a Mac is
    // the scroll command, not end of line, so it never placed the caret.) The editor reads a click's or an arrow
    // key's caret only on the selectionchange that follows, and Backspace acts on the editor's own caret: pressed
    // before that, it found the caret at the start of the text and did nothing (GitHub run 48915936716). So wait
    // until the editor itself has the caret where the key should act. The editor takes focus first: on focus
    // ProseMirror sets a 20 ms timer that puts its own caret back on the page when the page's differs, which
    // would undo a click whose caret it has not read yet (as RP-17b); the 20 ms timer set after it runs after it.
    const head = () => editor.evaluate((el: any) => el.editor.state.selection.head as number);
    const lineEnd = await editor.evaluate((el: any) => el.editor.state.doc.firstChild.nodeSize - 1);
    await editor.focus();
    await expect.poll(() => editor.evaluate((el: any) => el.editor.view.hasFocus() as boolean)).toBe(true);
    await editor.evaluate(() => new Promise((done) => setTimeout(done, 20)));
    const first = editor.locator("p").first();
    const box = (await first.boundingBox())!;
    await first.click({ position: { x: box.width - 4, y: box.height / 2 } });
    await expect.poll(head).toBe(lineEnd);
    if (style === "APA 7") {
      await page.keyboard.press("ArrowLeft");
      await expect.poll(head).toBe(lineEnd - 1);
    }
    await page.keyboard.press("Backspace");
    await expect(marks).toHaveCount(5);
    await expect(editor.locator('[data-footnote-id="fn-c1"]')).toHaveCount(0);
    await expect(editor).not.toContainText("(Okafor, 2019, p. 42)");
    // A record that cites a source stays when its mark goes: the same under both styles.
    await expect.poll(async () => JSON.stringify((await stored(page)).entries.find((e) => e.title === "Introduction")!.content)).not.toContain("fn-c1");
    expect(await records()).toEqual(recordsBefore);

    await page.keyboard.press("ControlOrMeta+z");
    await expect(marks).toHaveCount(6);
    await expect(editor.locator('[data-footnote-id="fn-c1"]')).toHaveCount(1);
    if (style === "APA 7") await expect(editor).toContainText("(Okafor, 2019, p. 42)", { timeout: 10000 });
    expect(await records()).toEqual(recordsBefore);
  });
}

test("a citation added with Cite here under APA stays where it was put after switching back", async ({ page }) => {
  await create(page, "Cite here stays", "Chicago");
  await seed(page);
  await openIntroduction(page);
  await chooseCitationStyle(page, "APA 7");
  const editor = editorOf(page);
  await expect(editor).toContainText("Tide pools matter (Okafor, 2019, p. 42).", { timeout: 10000 });
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Sea grass grows.");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  // As tests/ap-cite-inline.spec.ts does: a new source entered by hand, cited at the caret.
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Sea Grass");
  await page.getByLabel("Authors", { exact: true }).fill("Mira Lund");
  await page.getByLabel("Year", { exact: true }).fill("2020");
  await page.getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(7);
  const lastBlock = async () => {
    const content = (await stored(page)).entries.find((e) => e.title === "Introduction")!.content as { content: { content?: { type: string; text?: string }[] }[] };
    return content.content.at(-1)!.content!.map((n) => (n.type === "text" ? n.text : "[mark]")).join("");
  };
  // Cite here under APA puts the citation before the full stop, with a space.
  await expect.poll(lastBlock).toBe("Sea grass grows [mark].");
  const added = await lastBlock();

  await chooseCitationStyle(page, "Chicago");
  await expect.poll(async () => (await stored(page)).research.citationStyle).toBeUndefined();
  await expect(editor).toContainText("Tide pools matter.");
  expect(await lastBlock()).toBe(added);
  expect((await stored(page)).research.footnotes.some((n) => "apaMove" in n)).toBe(false);
});
