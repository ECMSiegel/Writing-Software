import { test, expect, type Locator, type Page } from "@playwright/test";
import { seedSections, watchWrites, writeKind, writesSince } from "./helpers/sectionScroll";
import { showTuckedSidebar } from "./helpers/settings";
import { listAction } from "./helpers/toolbarMenus";

// OW-1: in the normal view (scrolling mode off), a section whose last block is not a paragraph gets an empty last
// paragraph from the editor (TrailingNode) on its first transaction, and that paragraph is saved only with the first
// real edit. That first edit must keep the section's comments attached and on their words.

type Stored = {
  revision: number;
  entries: { id: string; text: string; content: { content: { type: string }[] }; contentRevision?: number }[];
  annotations?: { id: string; entryId: string; quote: string; anchor?: { from: number; to: number; status: string; entryRevision: number } }[];
};

async function stored(page: Page): Promise<Stored> {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!);
  });
}

/** Waits until no write has come for `quiet` ms (the save queue writes within 250 ms of an edit, 2 s at most). */
async function settle(page: Page, quiet = 2_500) {
  await expect
    .poll(() => page.evaluate((q) => {
      const writes = (window as unknown as { __writes?: { at: number }[] }).__writes ?? [];
      const last = writes.length ? writes[writes.length - 1].at : 0;
      return performance.now() - last >= q;
    }, quiet), { timeout: 30_000, intervals: [250] })
    .toBe(true);
}

type Ed = {
  schema: { nodeFromJSON(json: unknown): PMDoc };
  state: { doc: PMDoc; plugins: { key: string; getState(s: unknown): unknown }[] };
  commands: { insertContentAt(pos: number, text: string): boolean; setTextSelection(r: { from: number; to: number }): boolean; focus(): boolean };
};
type PMDoc = {
  content: { size: number; content: { type: { name: string } }[] };
  textBetween(from: number, to: number, sep?: string): string;
  descendants(f: (n: { isText: boolean; text?: string }, pos: number) => void): void;
};

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const cell = (text: string) => ({ type: "tableCell", content: [p(text)] });
// Each kind of last block, and the words in it that carry the second comment.
const LAST: Record<string, { block: unknown; words: string }> = {
  paragraph: { block: p("The very end."), words: "end" },
  table: { block: { type: "table", content: [{ type: "tableRow", content: [cell("alpha"), cell("beta")] }, { type: "tableRow", content: [cell("gamma"), cell("delta")] }] }, words: "delta" },
  "bullet list": { block: { type: "bulletList", content: [{ type: "listItem", content: [p("last item")] }] }, words: "item" },
  heading: { block: { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Last heading" }] }, words: "heading" },
  rule: { block: { type: "horizontalRule" }, words: "" },
};

// Undo depth in the normal view: after a click, and after two typed steps. Only what the writer did counts. The empty
// last paragraph the editor adds after a table, list, heading or rule is nobody's step (B3, src/undo/editorMarks.ts),
// so every ending counts the same: 0, then the 2 typed. (Until B3 that paragraph was a step, and they counted 1 and 3.)
const UNDO: Record<string, { clicked: number; typed: number }> = {
  paragraph: { clicked: 0, typed: 2 },
  table: { clicked: 0, typed: 2 },
  "bullet list": { clicked: 0, typed: 2 },
  heading: { clicked: 0, typed: 2 },
  rule: { clicked: 0, typed: 2 },
};

/** The position of `words` (first match) in `doc`, inside the page. */
const findIn = `(doc, words) => { let at = -1; doc.descendants((n, pos) => { if (at < 0 && n.isText && n.text.includes(words)) at = pos + n.text.indexOf(words); }); return at; }`;

/**
 * One section "Section 1": a paragraph, the paragraph with "note", and `last`. Comments on "note" and on the last
 * block's words are anchored in the saved document with the editor's own schema (as createCommentAnchor makes them).
 * With `seedComments: false` the section is saved without comments.
 */
async function fixture(page: Page, kind: string, seedComments = true) {
  const { block, words } = LAST[kind];
  const [id] = await seedSections(page, { count: 1, blocks: () => [p("Intro one."), p("After this comes the note."), block] });
  const box = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await box.evaluate((el, a) => {
    const editor = (el as unknown as { editor: Ed }).editor;
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const pr = JSON.parse(localStorage.getItem(key)!);
    pr.pageLayout = { paper: "letter", margin: 96, zoom: 100, ...(pr.pageLayout ?? {}), mode: "continuous" };
    const saved = editor.schema.nodeFromJSON(pr.entries.find((e: { id: string }) => e.id === a.entryId).content);
    const find = (0, eval)(a.findIn) as (d: PMDoc, w: string) => number;
    const size = saved.content.size;
    const comment = (cid: string, quote: string) => {
      const from = find(saved, quote);
      const to = from + quote.length;
      return {
        id: cid, entryId: a.entryId, quote, text: "Check this.", resolved: false, createdAt: "2026-12-16T00:00:00.000Z", kind: "comment",
        anchor: {
          version: 1, from, to, entryRevision: pr.entries[0].contentRevision ?? 0, status: "attached",
          prefix: saved.textBetween(Math.max(0, from - 48), from, "\n").slice(-48),
          suffix: saved.textBetween(to, Math.min(size, to + 48), "\n").slice(0, 48),
        },
      };
    };
    if (a.seed) pr.annotations = [comment("c-note", "note"), ...(a.words ? [comment("c-last", a.words)] : [])];
    localStorage.setItem(key, JSON.stringify(pr));
  }, { entryId: id, words, findIn, seed: seedComments });
  const before = await stored(page);
  await page.reload();
  await expect(box).toBeVisible({ timeout: 30_000 });
  await expect(box).toContainText("After this comes the note.");
  await page.waitForTimeout(300); // past Tiptap's create, which runs in a timeout after mount
  await settle(page, 1_000);
  // Nothing written by opening the section.
  expect((await writesSince(page, 0)).filter((w) => writeKind(w.key) !== "ui")).toEqual([]);
  return { id, box, before, words };
}

const blockTypes = (box: Locator) =>
  box.evaluate((el) => (el as unknown as { editor: Ed }).editor.state.doc.content.content.map((n) => n.type.name));
const textAt = (box: Locator, r: { from: number; to: number }) =>
  box.evaluate((el, a) => (el as unknown as { editor: Ed }).editor.state.doc.textBetween(a.from, a.to), r);
/** The editor's own Undo depth (prosemirror-history's done events). */
const undoDepth = (box: Locator) =>
  box.evaluate((el) => {
    const state = (el as unknown as { editor: Ed }).editor.state;
    const history = state.plugins.find((pl) => pl.key.startsWith("history$"))!;
    return (history.getState(state) as { done: { eventCount: number } }).done.eventCount;
  });

async function savedOnce(page: Page, box: Locator, id: string, before: Stored, typed: string) {
  await settle(page, 1_000);
  const after = await stored(page);
  expect(after.revision, "one saved change").toBe(before.revision + 1);
  const entry = after.entries.find((e) => e.id === id)!;
  expect(entry.text).toContain(typed);
  expect(entry.content.content.map((b) => b.type), "saved as the editor shows it").toEqual(await blockTypes(box));
  return { after, entry };
}

async function expectAttached(box: Locator, after: Stored, entry: Stored["entries"][number], cid: string, quote: string) {
  const c = after.annotations!.find((a) => a.id === cid)!;
  expect(c.anchor!.status, `${cid} stays attached`).toBe("attached");
  expect(c.anchor!.entryRevision).toBe(entry.contentRevision ?? 0);
  expect(await textAt(box, c.anchor!), `${cid} still on its words`).toBe(quote);
}

for (const kind of Object.keys(LAST)) {
  test.describe(`a section ending in a ${kind}`, () => {
    test("looking and clicking save nothing; click then type keeps both comments", async ({ page }) => {
      await watchWrites(page);
      const { id, box, before, words } = await fixture(page, kind);
      await box.getByText("Intro one.").click();
      await expect(box).toBeFocused();
      await settle(page);
      expect((await writesSince(page, 0)).filter((w) => writeKind(w.key) !== "ui"), "a click saves nothing").toEqual([]);
      expect((await stored(page)).revision).toBe(before.revision);
      console.log(`OW-1 ${kind}: blocks after a click ${JSON.stringify(await blockTypes(box))}`);
      await box.getByText("Intro one.").click({ position: { x: 1, y: 5 } });
      await page.keyboard.type("Z");
      await expect(box).toContainText("ZIntro one.");
      const { after, entry } = await savedOnce(page, box, id, before, "ZIntro one.");
      await expectAttached(box, after, entry, "c-note", "note");
      if (words) await expectAttached(box, after, entry, "c-last", words);
    });

    test("focus and type at once (no click) keeps both comments", async ({ page }) => {
      await watchWrites(page);
      const { id, box, before, words } = await fixture(page, kind);
      await box.focus();
      await page.keyboard.type("Y");
      await expect(box).toContainText("Y");
      const { after, entry } = await savedOnce(page, box, id, before, "Y");
      await expectAttached(box, after, entry, "c-note", "note");
      if (words) await expectAttached(box, after, entry, "c-last", words);
    });

    test("comments made in the app are kept by the first edit", async ({ page }) => {
      await watchWrites(page);
      const { id, box, before, words } = await fixture(page, kind, false);
      for (const quote of words ? ["note", words] : ["note"]) {
        await box.evaluate((el, a) => {
          const editor = (el as unknown as { editor: Ed }).editor;
          const from = ((0, eval)(a.findIn) as (d: PMDoc, w: string) => number)(editor.state.doc, a.quote);
          editor.commands.setTextSelection({ from, to: from + a.quote.length });
          editor.commands.focus();
        }, { findIn, quote });
        await expect.poll(() => box.evaluate(() => window.getSelection()?.toString() ?? "")).toBe(quote);
        await page.getByRole("button", { name: "Comment on selection" }).click();
        await page.getByLabel("Comment", { exact: true }).fill(`About ${quote}`);
        await page.getByRole("button", { name: "Save", exact: true }).click();
        await expect(page.getByLabel("Comment", { exact: true })).toHaveCount(0);
      }
      await settle(page, 1_000);
      const commented = await stored(page);
      expect(commented.annotations!.map((a) => a.anchor!.status)).toEqual(words ? ["attached", "attached"] : ["attached"]);
      await box.getByText("Intro one.").click({ position: { x: 1, y: 5 } });
      await page.keyboard.type("Z");
      await expect(box).toContainText("ZIntro one.");
      const { after, entry } = await savedOnce(page, box, id, commented, "ZIntro one.");
      expect(after.revision).toBeGreaterThan(before.revision);
      for (const a of commented.annotations!) await expectAttached(box, after, entry, a.id, a.quote);
    });

    test("Undo depth counts only what was typed, and a comment whose words are typed over still detaches", async ({ page }) => {
      await watchWrites(page);
      const { id, box, before, words } = await fixture(page, kind);
      await box.getByText("Intro one.").click({ position: { x: 1, y: 5 } });
      const clicked = await undoDepth(box);
      await page.keyboard.type("Z");
      await page.waitForTimeout(700); // a new Undo step
      await page.keyboard.type("Q");
      await expect(box).toContainText("ZQIntro one.");
      const typed = await undoDepth(box);
      console.log(`OW-1 ${kind}: undo depth after a click ${clicked}, after two typed steps ${typed}`);
      expect({ clicked, typed }).toEqual(UNDO[kind]);
      await settle(page, 1_000);
      // Type over "note": its comment detaches; the other stays.
      await box.evaluate((el, a) => {
        const editor = (el as unknown as { editor: Ed }).editor;
        const from = ((0, eval)(a.findIn) as (d: PMDoc, w: string) => number)(editor.state.doc, "note");
        editor.commands.setTextSelection({ from, to: from + 4 });
        editor.commands.focus();
      }, { findIn });
      await expect.poll(() => box.evaluate(() => window.getSelection()?.toString() ?? "")).toBe("note");
      await page.keyboard.type("word");
      await expect(box).toContainText("comes the word.");
      await settle(page, 1_000);
      const after = await stored(page);
      const entry = after.entries.find((e) => e.id === id)!;
      expect(after.revision).toBeGreaterThan(before.revision);
      expect(after.annotations!.find((a) => a.id === "c-note")!.anchor!.status).toBe("detached");
      if (words) await expectAttached(box, after, entry, "c-last", words);
    });
  });
}

// OW-4: a section saved ending in a paragraph, where an edit itself makes the last block a heading, list or quote:
// TrailingNode adds its empty paragraph to that edit. Comments stay on their own words through the change, its Undo
// and its Redo; a comment whose own words go still detaches.
async function storedComments(page: Page, box: Locator) {
  const now = await stored(page);
  return Promise.all(now.annotations!.map(async (a) => ({
    id: a.id, status: a.anchor!.status, quote: a.quote,
    text: a.anchor!.status === "attached" ? await textAt(box, a.anchor!) : null,
  })));
}
const KEPT = [
  { id: "c-note", status: "attached", quote: "note", text: "note" },
  { id: "c-last", status: "attached", quote: "end", text: "end" },
];
const lastBlocks = (box: Locator) => blockTypes(box).then((t) => t.slice(-2));
/** Caret at the start of the last paragraph ("The very end."). */
async function caretInLast(box: Locator) {
  await box.getByText("The very end.").click({ position: { x: 1, y: 5 } });
  await expect.poll(() => box.evaluate((el) => {
    const ed = (el as unknown as { editor: { state: { selection: { $from: { parent: { textContent: string }; parentOffset: number } } } } }).editor;
    return [ed.state.selection.$from.parent.textContent, ed.state.selection.$from.parentOffset];
  })).toEqual(["The very end.", 0]);
}

const OW4: Record<string, { block: string; toolbar: (page: Page) => Promise<void>; shortcut: string; typed: string }> = {
  heading: {
    block: "heading", shortcut: "ControlOrMeta+Alt+2", typed: "## ",
    toolbar: async (page) => {
      await page.getByRole("button", { name: "Paragraph style" }).click();
      await page.getByRole("option", { name: "Heading 2", exact: true }).first().click();
    },
  },
  "bullet list": { block: "bulletList", shortcut: "ControlOrMeta+Shift+8", typed: "- ",
    toolbar: (page) => listAction(page, "Bullet list") },
  "numbered list": { block: "orderedList", shortcut: "ControlOrMeta+Shift+7", typed: "1. ",
    toolbar: (page) => listAction(page, "Numbered list") },
  quote: { block: "blockquote", shortcut: "ControlOrMeta+Shift+b", typed: "> ",
    toolbar: (page) => listAction(page, "Block quote") },
};

test.describe("OW-4: the last paragraph becomes a heading, list or quote", () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 2560, height: 1415 }); });
  for (const [kind, r] of Object.entries(OW4)) {
    for (const route of ["toolbar", "shortcut", "typed"] as const) {
      test(`${kind} by ${route}: comments stay on their own words through the change, Undo and Redo`, async ({ page }) => {
        await watchWrites(page);
        const { box, before } = await fixture(page, "paragraph");
        await caretInLast(box);
        if (route === "toolbar") await r.toolbar(page);
        else if (route === "shortcut") await page.keyboard.press(r.shortcut);
        else await page.keyboard.type(r.typed);
        await expect.poll(() => lastBlocks(box)).toEqual([r.block, "paragraph"]);
        await expect(box).toContainText("The very end.");
        await settle(page, 1_000);
        expect((await stored(page)).revision).toBeGreaterThan(before.revision);
        expect(await storedComments(page, box), "after the change").toEqual(KEPT);
        await page.keyboard.press("ControlOrMeta+z");
        await expect.poll(() => lastBlocks(box)).not.toEqual([r.block, "paragraph"]);
        await settle(page, 1_000);
        console.log(`OW-4 ${kind} by ${route}: after Undo ${JSON.stringify(await blockTypes(box))}`);
        expect(await storedComments(page, box), "after Undo").toEqual(KEPT);
        await page.keyboard.press("ControlOrMeta+Shift+z");
        await expect.poll(() => lastBlocks(box)).toEqual([r.block, "paragraph"]);
        await settle(page, 1_000);
        expect(await storedComments(page, box), "after Redo").toEqual(KEPT);
      });
    }
  }

  test("a comment whose own words are cut while the last paragraph becomes a heading still detaches", async ({ page }) => {
    await watchWrites(page);
    const { box } = await fixture(page, "paragraph");
    await box.evaluate((el, a) => {
      const editor = (el as unknown as { editor: Ed }).editor;
      const from = ((0, eval)(a.findIn) as (d: PMDoc, w: string) => number)(editor.state.doc, "very end");
      editor.commands.setTextSelection({ from, to: from + "very end".length });
      editor.commands.focus();
    }, { findIn });
    await expect.poll(() => box.evaluate(() => window.getSelection()?.toString() ?? "")).toBe("very end");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("ControlOrMeta+Alt+2");
    await expect.poll(() => lastBlocks(box)).toEqual(["heading", "paragraph"]);
    await settle(page, 1_000);
    const now = await storedComments(page, box);
    expect(now[0]).toEqual(KEPT[0]);
    expect(now[1].status).toBe("detached");
  });

  test("deleting the empty last line after a table keeps the comments", async ({ page }) => {
    await watchWrites(page);
    const { box } = await fixture(page, "table");
    // The first edit saves the table's empty last line (OW-1).
    await box.getByText("Intro one.").click({ position: { x: 1, y: 5 } });
    await page.keyboard.type("Z");
    await settle(page, 1_000);
    await box.evaluate((el) => {
      const editor = (el as unknown as { editor: Ed & { commands: { setTextSelection(p: number): boolean } } }).editor;
      editor.commands.setTextSelection(editor.state.doc.content.size - 1);
      editor.commands.focus();
    });
    // One Backspace: the empty last line cannot really go (TrailingNode puts it back); a second Backspace would
    // delete the last letter of "delta" and rightly detach its comment (seen in the first run).
    await page.keyboard.press("Backspace");
    await settle(page, 1_000);
    console.log(`OW-4 table: blocks after Backspace on the empty last line ${JSON.stringify(await blockTypes(box))}`);
    await expect(box).toContainText("delta");
    expect(await storedComments(page, box)).toEqual([
      { id: "c-note", status: "attached", quote: "note", text: "note" },
      { id: "c-last", status: "attached", quote: "delta", text: "delta" },
    ]);
  });

  test("Move to Fragments as the first edit in a section ending in a table keeps the comments outside the cut", async ({ page }) => {
    await watchWrites(page);
    const { box, before } = await fixture(page, "table");
    await box.evaluate((el) => {
      const editor = (el as unknown as { editor: Ed }).editor;
      editor.commands.setTextSelection({ from: 1, to: 1 + "Intro one.".length });
      editor.commands.focus();
    });
    await expect.poll(() => box.evaluate(() => window.getSelection()?.toString() ?? "")).toBe("Intro one.");
    await page.keyboard.press("ControlOrMeta+Shift+m");
    await expect(box).not.toContainText("Intro one.");
    await settle(page, 1_000);
    const after = await stored(page);
    expect(after.revision).toBeGreaterThan(before.revision);
    expect(after.entries.some((e) => e.text.includes("Intro one."))).toBe(true);
    expect(await storedComments(page, box)).toEqual([
      { id: "c-note", status: "attached", quote: "note", text: "note" },
      { id: "c-last", status: "attached", quote: "delta", text: "delta" },
    ]);
  });

  test("the same section cannot be open in two panes", async ({ page }) => {
    await fixture(page, "table");
    // The one writing pane is itself a .split-pane ("Left pane"); a second would add "Writing editor, right pane".
    await expect(page.locator(".split-pane")).toHaveCount(1);
    await showTuckedSidebar(page);
    await page.locator('.sidebar-group[data-group="manuscript"] .entry-row').filter({ hasText: /^Section 1/ }).first()
      .click({ modifiers: ["ControlOrMeta"] });
    await page.waitForTimeout(500);
    await expect(page.locator(".split-pane")).toHaveCount(1);
    await expect(page.getByRole("textbox", { name: /right pane/ })).toHaveCount(0);
  });
});
