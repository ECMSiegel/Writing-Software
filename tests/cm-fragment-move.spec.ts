import { expect, test, type Locator, type Page } from "@playwright/test";
import { editorCaughtUp, selectWords } from "./editor-sync";
import { historyOf, redo, undo } from "./helpers/commentHistory";
import { seedSections } from "./helpers/sectionScroll";

// Card C14: moving a passage to Fragments takes its comments along, and they stay on their words there.

const p = (text = "") => (text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" });
const cell = (text: string) => ({ type: "tableCell", content: [p(text)] });
/** One cell short in its second row: the editor repairs it right after the change that brings it. */
const RAGGED = { type: "table", content: [{ type: "tableRow", content: [cell("a"), cell("b")] }, { type: "tableRow", content: [cell("c")] }] };

/** What is saved: each section's and fragment's words, and where each comment stands: "one: Echo in F". */
const stored = (page: Page) =>
  page.evaluate(() => {
    type Node = { type: string; text?: string; content?: Node[] };
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const sections = project.order.map((id: string) => project.entries.find((e: { id: string }) => e.id === id));
    const fragments = project.entries.filter((e: { kind: string }) => e.kind === "fragment");
    /** The words between two positions of a saved entry, as the editor reads them. */
    const wordsAt = (doc: Node, from: number, to: number) => {
      let out = "", at = 0;
      const walk = (node: Node) => {
        if (node.text !== undefined) {
          out += node.text.slice(Math.max(0, from - at), Math.max(0, to - at));
          at += node.text.length;
        } else {
          if (node.type === "paragraph" && at < to && out) out += "\n";
          at += 1;
          for (const child of node.content ?? []) walk(child);
          at += 1;
        }
      };
      for (const child of doc.content ?? []) walk(child);
      return out;
    };
    const words = (e: { content: Node }) => wordsAt(e.content, 0, Infinity).replace(/\n+$/, "").replace(/\n+/g, " / ").trim();
    return {
      sections: sections.map(words) as string[],
      fragments: fragments.map(words) as string[],
      comments: (project.annotations ?? []).map((a: any) => {
        const entry = project.entries.find((e: { id: string }) => e.id === a.entryId);
        const where = entry.kind === "fragment" ? "F" : project.order.indexOf(a.entryId) + 1;
        if (a.anchor.status !== "attached") return `${a.text}: ${a.anchor.lost ? "lost" : a.anchor.status} in ${where}`;
        const found = wordsAt(entry.content, a.anchor.from, a.anchor.to);
        const sound = found === a.quote && a.anchor.entryRevision === (entry.contentRevision ?? 0);
        return `${a.text}: ${sound ? a.quote : `WRONG ${found}`} in ${where}`;
      }) as string[],
    };
  });
type Stored = Awaited<ReturnType<typeof stored>>;
const { comments, back, walk } = historyOf(stored);

async function seed(page: Page, blocks: unknown[], scroll = false) {
  await page.setViewportSize({ width: 1600, height: 950 });
  await seedSections(page, { count: 1, scroll, blocks: () => blocks });
  const editor = page.getByRole("textbox", { name: scroll ? "Writing editor, Section 1" : "Writing editor", exact: true });
  await expect(editor).toBeVisible();
  return editor;
}

/** Selects from the start of `first` (its `nth` time) to the end of `last`; with `caret`, puts the caret after it. */
const select = (editor: Locator, first: string, { nth = 0, last = first, caret = undefined as "end" | undefined } = {}) =>
  selectWords(editor, first, nth, { last, caret });

async function comment(page: Page, editor: Locator, note: string, words: string, nth = 0) {
  await select(editor, words, { nth });
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await expect(page.locator(".comment-layer").getByRole("textbox", { name: "Comment", exact: true })).toBeFocused();
  await page.keyboard.type(note);
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await stored(page)).comments.some((c) => c.startsWith(`${note}:`))).toBe(true);
}

async function moveToFragments(page: Page, editor: Locator, words: string) {
  await select(editor, words);
  await page.keyboard.press("ControlOrMeta+Shift+m");
  await expect.poll(async () => (await stored(page)).fragments.length).toBe(1);
}

/** The panel's own editor of the one fragment. */
async function inPanel(page: Page) {
  await page.locator(".group-title").filter({ hasText: /^Fragments$/ }).click();
  await page.locator(".fragment-library .fragment-title").first().click();
  const text = page.locator(".fragment-library .fragment-text");
  await expect(text).toBeVisible();
  return text;
}

const PASSAGE = "Say Echo now. ";

for (const scroll of [false, true]) {
  test(`the comment goes with its words; one Undo brings back both (Scroll through sections ${scroll ? "on" : "off"})`, async ({ page }) => {
    const editor = await seed(page, [p("Say Echo now. Tail.")], scroll);
    await comment(page, editor, "one", "Echo");
    const start = await stored(page);
    await moveToFragments(page, editor, PASSAGE);
    await comments(page, "one: Echo in F");
    const moved = await stored(page);
    expect(moved.sections).toEqual(["Tail."]);
    expect(moved.fragments).toEqual(["Say Echo now."]);
    await walk(page, [start, moved]);
    await page.reload();
    await expect(editor).toBeVisible();
    await back(page, moved);
  });
}

test("two equal passages: the one moved takes its comment, the other keeps its own", async ({ page }) => {
  const editor = await seed(page, [p("Say Echo now. Say Echo now.")]);
  await comment(page, editor, "one", "Echo", 0);
  await comment(page, editor, "two", "Echo", 1);
  const start = await stored(page);
  await moveToFragments(page, editor, PASSAGE);
  await comments(page, "one: Echo in F", "two: Echo in 1");
  await walk(page, [start, await stored(page)]);
});

test("typing in the Fragments panel keeps the comment on its words; letters deleted there come back with Undo", async ({ page }) => {
  const editor = await seed(page, [p("Say Echo now. Tail.")]);
  await comment(page, editor, "one", "Echo");
  await moveToFragments(page, editor, PASSAGE);
  await comments(page, "one: Echo in F");
  const panel = await inPanel(page);
  await select(panel, "Say ", { caret: "end" });
  await page.keyboard.type("an ");
  await expect.poll(async () => (await stored(page)).fragments).toEqual(["Say an Echo now."]);
  await comments(page, "one: Echo in F");
  await page.waitForTimeout(700); // the typing and the delete are two steps of the panel's own Undo
  await select(panel, "Echo");
  await page.keyboard.press("Backspace");
  await comments(page, "one: lost in F");
  await undo(page);
  await comments(page, "one: Echo in F");
});

test("the fragment opened in the editor: letters deleted there come back, and Undo goes all the way back", async ({ page }) => {
  const editor = await seed(page, [p("Say Echo now. Tail.")]);
  await comment(page, editor, "one", "Echo");
  const start = await stored(page);
  await moveToFragments(page, editor, PASSAGE);
  await comments(page, "one: Echo in F");
  const moved = await stored(page);
  await inPanel(page);
  await page.getByRole("button", { name: "Open in editor" }).click();
  await expect(editor).toContainText("Say Echo now.");
  await select(editor, "Ec", { caret: "end" });
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await comments(page, "one: ho in F");
  // The first Undo brings the letters back, the next one the move. Redo gives the move again; the letters deleted in
  // the page that the Undo took away are not redone.
  await undo(page);
  await back(page, moved);
  await undo(page);
  await back(page, start);
  await redo(page);
  await back(page, moved);
});

test("a comment shortened before the move is whole again after Undo all the way back", async ({ page }) => {
  const editor = await seed(page, [p("Say Echo now. Tail.")]);
  await comment(page, editor, "one", "Echo");
  const start = await stored(page);
  await select(editor, "Echo", { caret: "end" });
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await comments(page, "one: Ec in 1");
  const shortened = await stored(page);
  await moveToFragments(page, editor, "Say Ec now. ");
  await comments(page, "one: Ec in F");
  const moved = await stored(page);
  // The words right where the passage stood: what Undo puts back there first is not the comment's neighbour.
  await select(editor, "Ta");
  await page.keyboard.press("Backspace");
  await expect.poll(async () => (await stored(page)).sections).toEqual(["il."]);
  const states = [start, shortened, moved, await stored(page)];
  await walk(page, states);
  await walk(page, states); // Redo of the move does not forget what the comment was
});

/**
 * One change of the editor at both ends of the text: a letter at the end and the ragged table at the start. The words
 * between are inside what differs, so only the change itself, handed on with the repair, can tell they never moved.
 */
const addTable = (box: Locator) => box.evaluate((el: any, table) =>
  el.editor.chain().insertContentAt(el.editor.state.doc.content.size - 1, "x").insertContentAt(0, table).run(), RAGGED);

test("an edit that brings a table repair keeps the comments on the page", async ({ page }) => {
  const editor = await seed(page, [p("Say Echo now."), p("Tail stays.")]);
  await comment(page, editor, "one", "Echo");
  await comment(page, editor, "two", "stays");
  await addTable(editor);
  await expect.poll(async () => (await stored(page)).sections[0]).toBe("a / b / c / Say Echo now. / Tail stays.x");
  await comments(page, "one: Echo in 1", "two: stays in 1");
});

test("the same in the Fragments panel: the comment that came along stays", async ({ page }) => {
  const editor = await seed(page, [p("Say Echo now."), p("Tail stays.")]);
  await comment(page, editor, "one", "Echo");
  await moveToFragments(page, editor, "Say Echo now.");
  await comments(page, "one: Echo in F");
  await addTable(await inPanel(page));
  await expect.poll(async () => (await stored(page)).fragments[0]).toBe("a / b / c / Say Echo now.x");
  await comments(page, "one: Echo in F");
});

test("Scroll through sections, a section that ends in a heading: the move saves the empty line the editor adds, and typing and Undo go on from there", async ({ page }) => {
  const faults: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") faults.push(m.text()); });
  const editor = await seed(page, [p("Say Echo now."), p("Middle gap words."), { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "End" }] }], true);
  await comment(page, editor, "one", "Echo");
  await comment(page, editor, "two", "gap");
  const start = await stored(page);
  await moveToFragments(page, editor, "Say Echo now.");
  await comments(page, "one: Echo in F", "two: gap in 1");
  // `stored` leaves empty lines out, so the last line is asked for by itself.
  expect(await page.evaluate(() => {
    const p = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!)!);
    return p.entries.find((e: { id: string }) => e.id === p.order[0]).content.content.map((n: { type: string }) => n.type);
  })).toEqual(["paragraph", "heading", "paragraph"]);
  const moved = await stored(page);
  await select(editor, "Middle", { caret: "end" });
  await page.keyboard.type("!");
  await expect.poll(async () => (await stored(page)).sections[0]).toBe("Middle! gap words.End"); // no slash: `stored` parts paragraphs only
  await comments(page, "one: Echo in F", "two: gap in 1");
  await walk(page, [start, moved, await stored(page)]);
  expect(faults).toEqual([]);
});

test("Scroll through sections, a section that ends in a heading: a Replace in project before the move can still be undone", async ({ page }) => {
  const editor = await seed(page, [p("Say Echo now."), p("Middle gap words."), { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "End" }] }], true);
  await comment(page, editor, "one", "Echo");
  const start = await stored(page);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("personal-word:replace-in-project", { detail: { query: "Middle" } })));
  const dialog = page.getByRole("dialog", { name: "Replace in project" });
  await dialog.getByLabel("Replace with").fill("Centre");
  await dialog.getByRole("button", { name: "Replace all" }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await stored(page)).sections[0]).toContain("Centre gap");
  const replaced = await stored(page);
  await moveToFragments(page, editor, "Say Echo now.");
  await comments(page, "one: Echo in F");
  const states = [start, replaced, await stored(page)];
  await walk(page, states);
  await walk(page, states);
});

test("a click on a moved list in the panel leaves the move's Undo", async ({ page }) => {
  const item = (text: string) => ({ type: "listItem", content: [p(text)] });
  const editor = await seed(page, [{ type: "bulletList", content: [item("One Echo two."), item("Three.")] }, p("Tail.")]);
  await comment(page, editor, "one", "Echo");
  const start = await stored(page);
  await moveToFragments(page, editor, "One Echo two.");
  const panel = await inPanel(page);
  await panel.click();
  await editorCaughtUp(panel);
  await editor.focus();
  await undo(page);
  await back(page, start);
});

/** Moves a passage that needs mending before it can be stored; it is saved, survives a reload, and one Undo brings all back. */
async function movedAndSaved(page: Page, editor: Locator, start: Stored, fragment: string, ...where: string[]) {
  await page.keyboard.press("ControlOrMeta+Shift+m");
  await expect.poll(async () => (await stored(page)).fragments).toEqual([fragment]);
  await comments(page, ...where);
  await expect(page.getByText("Save failed")).toHaveCount(0);
  const moved = await stored(page);
  await walk(page, [start, moved]);
  await page.reload();
  await expect(editor).toBeVisible();
  await back(page, moved);
}

test("a passage across merged cells is moved, not refused", async ({ page }) => {
  const merged = (text: string, attrs: object) => ({ ...cell(text), attrs });
  const table = { type: "table", content: [{ type: "tableRow", content: [cell("alpha"), cell("beta"), merged("gamma", { rowspan: 2 })] }, { type: "tableRow", content: [merged("delta", { colspan: 2 })] }] };
  const editor = await seed(page, [table, p("Below words.")]);
  await comment(page, editor, "one", "gamma");
  const start = await stored(page);
  await select(editor, "beta", { last: "delta" });
  await movedAndSaved(page, editor, start, "beta / gamma / delta", "one: gamma in F");
});

test("words of an inner list item: the fragment is saved as an item, its comment on its words", async ({ page }) => {
  const item = (...content: unknown[]) => ({ type: "listItem", content });
  const list = (...content: unknown[]) => ({ type: "bulletList", content });
  const editor = await seed(page, [list(item(p("Outer."), list(item(p("Inner Echo words.")), item(p("Rest."))))), p("Tail.")]);
  await comment(page, editor, "one", "Echo");
  const start = await stored(page);
  await select(editor, "Echo words.");
  await movedAndSaved(page, editor, start, "Echo words.", "one: Echo in F");
});

test("a passage from a table cell to below the table: the fragment is saved with its table evened out", async ({ page }) => {
  const table = { type: "table", content: [{ type: "tableRow", content: [cell("alpha"), cell("beta")] }, { type: "tableRow", content: [cell("gamma"), cell("delta")] }] };
  const editor = await seed(page, [table, p("Below words.")]);
  await comment(page, editor, "one", "gamma");
  await comment(page, editor, "two", "Below");
  const start = await stored(page);
  await select(editor, "eta", { last: "Below" });
  await movedAndSaved(page, editor, start, "eta / gamma / delta / Below", "one: gamma in F", "two: Below in F");
});
