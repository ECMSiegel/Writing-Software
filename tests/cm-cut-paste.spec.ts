import { expect, test, type Locator, type Page } from "@playwright/test";
import { sampleById } from "../src/import/pasteSamples";
import { editorCaughtUp } from "./editor-sync";
import { seedSections } from "./helpers/sectionScroll";

// Card C15: cutting words and pasting them elsewhere moves their comment, in the paste's own step of undo.
// Every cut, copy and paste here is a made event with a clipboard of its own: the Mac's is not used.

const p = (text = "") => (text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" });
const list = (text: string) => ({ type: "bulletList", content: [{ type: "listItem", content: [p(text)] }] });
const table = (...rows: string[][]) => ({
  type: "table",
  content: rows.map((words) => ({ type: "tableRow", content: words.map((w) => ({ type: "tableCell", content: [p(w)] })) })),
});

const undo = (page: Page) => page.keyboard.press("ControlOrMeta+z");
const redo = (page: Page) => page.keyboard.press("ControlOrMeta+Shift+z");
const row = (page: Page, n: number) => page.locator(".sidebar .entry-main").filter({ hasText: new RegExp(`^Section ${n}(?!\\d)`) });

/** What is saved: each section's words, every note's record, and where each comment stands: "one: Echo in 2". */
const stored = (page: Page) =>
  page.evaluate(() => {
    type Node = { type: string; text?: string; content?: Node[] };
    const leaves = new Set(["footnoteReference", "hardBreak", "image", "horizontalRule", "pageBreak"]);
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const sections = project.order.map((id: string) => project.entries.find((e: { id: string }) => e.id === id));
    /** The words between two positions of a saved section, as the editor reads them. */
    const wordsAt = (doc: Node, from: number, to: number) => {
      let out = "", at = 0;
      const walk = (node: Node) => {
        if (node.text !== undefined) {
          out += node.text.slice(Math.max(0, from - at), Math.max(0, to - at));
          at += node.text.length;
        } else if (leaves.has(node.type)) at += 1;
        else {
          if (/paragraph|heading/.test(node.type) && at < to && out) out += "\n";
          at += 1;
          for (const child of node.content ?? []) walk(child);
          at += 1;
        }
      };
      for (const child of doc.content ?? []) walk(child);
      return out;
    };
    return {
      // Read from the content: a seeded section's `text` is the seed's own until the first edit there.
      text: sections.map((e: { content: Node }) => wordsAt(e.content, 0, Infinity).replace(/\n+$/, "").replace(/\n+/g, " / ").trim()) as string[],
      notes: (project.research?.footnotes ?? []).map((n: { text: string }) => n.text) as string[],
      comments: (project.annotations ?? []).map((a: any) => {
        const n = project.order.indexOf(a.entryId) + 1;
        if (a.anchor.status !== "attached") return `${a.text}: ${a.anchor.lost ? "lost" : a.anchor.status} in ${n}`;
        const entry = sections[n - 1];
        const words = wordsAt(entry.content, a.anchor.from, a.anchor.to);
        const sound = words === a.quote && a.anchor.entryRevision === (entry.contentRevision ?? 0);
        return `${a.text}: ${sound ? a.quote : `WRONG ${words}`} in ${n}`;
      }) as string[],
    };
  });
type Stored = Awaited<ReturnType<typeof stored>>;
const comments = (page: Page, ...where: string[]) => expect.poll(async () => (await stored(page)).comments).toEqual(where);
const back = (page: Page, state: Stored) => expect.poll(() => stored(page)).toEqual(state);

/** From the state after the last action: every Undo gives the state before it, every Redo the one after. */
async function walk(page: Page, states: Stored[]) {
  await back(page, states[states.length - 1]);
  for (let i = states.length - 2; i >= 0; i--) {
    await undo(page);
    await back(page, states[i]);
  }
  for (const state of states.slice(1)) {
    await redo(page);
    await back(page, state);
  }
}

const editorOf = (page: Page, name = "Writing editor") => page.getByRole("textbox", { name, exact: true });

async function seed(page: Page, sections: unknown[][], options: { scroll?: boolean; split?: boolean; extra?: object } = {}) {
  await page.setViewportSize({ width: 1600, height: 950 });
  await seedSections(page, { count: sections.length, scroll: options.scroll, blocks: (i) => sections[i] });
  if (options.extra) {
    await page.evaluate((extra) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), ...extra }));
    }, options.extra);
    await page.reload();
  }
  if (options.scroll) return [editorOf(page, "Writing editor, Section 1"), editorOf(page, "Writing editor, Section 2")] as const;
  if (options.split) await row(page, 2).click({ modifiers: ["ControlOrMeta"] });
  await expect(editorOf(page)).toBeVisible();
  return [editorOf(page), editorOf(page, "Writing editor, right pane")] as const;
}

/** Selects `words` where they stand the `nth` time (with no `to`), or puts the caret right after them (`to`: "end"). */
async function select(editor: Locator, words: string, nth = 0, caret?: "start" | "end") {
  await editor.focus();
  await editorCaughtUp(editor);
  await editor.evaluate((el: any, { words, nth, caret }) => {
    const found: number[] = [];
    el.editor.state.doc.descendants((n: { isText: boolean; text?: string }, pos: number) => {
      if (!n.isText) return;
      for (let at = n.text!.indexOf(words); at >= 0; at = n.text!.indexOf(words, at + 1)) found.push(pos + at);
    });
    const from = found[nth], to = from + words.length;
    el.editor.commands.setTextSelection(caret ? (caret === "end" ? to : from) : { from, to });
  }, { words, nth, caret });
  await editorCaughtUp(editor);
}
/** Selects the cells from the `a`th to the `b`th of the section, as a click and a Shift-click do. */
async function selectCells(editor: Locator, a: number, b: number) {
  await editor.locator("td").nth(a).click();
  await editorCaughtUp(editor);
  await editor.locator("td").nth(b).click({ modifiers: ["Shift"] });
  await expect.poll(() => editor.evaluate((el: any) => el.editor.state.selection.ranges.length)).toBe(b - a + 1);
}
/** From the start of `first` to the end of `last`, as one selection. */
async function selectFrom(editor: Locator, first: string, last: string) {
  await editor.focus();
  await editorCaughtUp(editor);
  await editor.evaluate((el: any, [first, last]) => {
    const at = (words: string) => {
      let found = -1;
      el.editor.state.doc.descendants((n: { isText: boolean; text?: string }, pos: number) => {
        if (found < 0 && n.isText && n.text!.includes(words)) found = pos + n.text!.indexOf(words);
      });
      return found;
    };
    el.editor.commands.setTextSelection({ from: at(first), to: at(last) + last.length });
  }, [first, last]);
  await editorCaughtUp(editor);
}

async function comment(page: Page, editor: Locator, note: string, words: string, nth = 0, last?: string) {
  if (last) await selectFrom(editor, words, last);
  else await select(editor, words, nth);
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await page.getByLabel("Comment", { exact: true }).fill(note);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await stored(page)).comments.some((c) => c.startsWith(`${note}:`))).toBe(true);
}

type Clip = { html?: string; text?: string };
/** A cut, copy or paste through the editor's own handlers, with a clipboard of the test's. `plain`: Shift+Cmd+V. */
const clip = (editor: Locator, type: "cut" | "copy" | "paste", options: { plain?: boolean; give?: Clip } = {}) =>
  editor.evaluate((el, { type, plain, give }) => {
    const held = window as unknown as { __clip?: DataTransfer };
    if (type !== "paste" || give) held.__clip = new DataTransfer();
    if (give?.html !== undefined) held.__clip!.setData("text/html", give.html);
    if (give?.text !== undefined) held.__clip!.setData("text/plain", give.text);
    if (plain) el.dispatchEvent(new KeyboardEvent("keydown", { key: "V", code: "KeyV", metaKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    el.dispatchEvent(new ClipboardEvent(type, { clipboardData: held.__clip, bubbles: true, cancelable: true }));
  }, { type, plain: !!options.plain, give: options.give });

const FIRST = [p("Say Echo now. Tail.")];
const HERE = [p("Here: ")];

test("cut in one pane and pasted in the other: one Undo per step, all the way back and forward", async ({ page }) => {
  const [left, right] = await seed(page, [FIRST, HERE], { split: true });
  await comment(page, left, "one", "Echo");
  const start = await stored(page);
  await selectFrom(left, "Say", "now. ");
  await clip(left, "cut");
  await comments(page, "one: lost in 1");
  const cut = await stored(page);
  await select(right, "Here: ", 0, "end");
  await clip(right, "paste");
  await comments(page, "one: Echo in 2");
  const pasted = await stored(page);
  expect(pasted.text).toEqual(["Tail.", "Here: Say Echo now."]);
  // One Undo takes the pasted words and the comment with them; the next one the cut. No step between.
  await walk(page, [start, cut, pasted]);
  await page.reload();
  await expect(editorOf(page)).toBeVisible();
  await back(page, pasted);
});

for (const [name, there, over] of [["the other pane", 1, ""], ["the same section, over the words round the old place", 0, "etw"]] as const)
  test(`pasted in ${name}, then the words beside the old place deleted: Undo all the way brings the comment back`, async ({ page }) => {
    const panes = await seed(page, [[p("Some say Echo now two words."), p("End.")], HERE], { split: true });
    await comment(page, panes[0], "one", "Echo");
    const states = [await stored(page)];
    await select(panes[0], " say Echo now ");
    await clip(panes[0], "cut");
    await comments(page, "one: lost in 1");
    states.push(await stored(page));
    await select(panes[there], over || "Here: ", 0, over ? undefined : "end");
    await clip(panes[there], "paste");
    await comments(page, `one: Echo in ${there + 1}`);
    states.push(await stored(page));
    await select(panes[0], there ? "etwo" : "o words");
    await page.keyboard.press("Backspace");
    await expect.poll(async () => (await stored(page)).text[0]).not.toBe(states[2].text[0]);
    states.push(await stored(page));
    await walk(page, states);
  });

test("cut, type, paste: the typing is a step of its own, and the comment still follows", async ({ page }) => {
  const [left, right] = await seed(page, [FIRST, HERE], { split: true });
  await comment(page, left, "one", "Echo");
  const start = await stored(page);
  await selectFrom(left, "Say", "now. ");
  await clip(left, "cut");
  await comments(page, "one: lost in 1");
  const cut = await stored(page);
  await select(right, "Here: ", 0, "start");
  await page.keyboard.type("So ");
  await expect.poll(async () => (await stored(page)).text[1]).toBe("So Here:");
  const typed = await stored(page);
  await select(right, "So Here: ", 0, "end");
  await clip(right, "paste");
  await comments(page, "one: Echo in 2");
  await walk(page, [start, cut, typed, await stored(page)]);
});

test("in one pane: cut in one section, shown the other, pasted there", async ({ page }) => {
  const [editor] = await seed(page, [FIRST, HERE]);
  await comment(page, editor, "one", "Echo");
  await page.reload(); // so that nothing is older than the cut to undo
  await expect(editor).toBeVisible();
  await selectFrom(editor, "Say", "now. ");
  await clip(editor, "cut");
  await comments(page, "one: lost in 1");
  const cut = await stored(page);
  await row(page, 2).click();
  await expect(editor).toContainText("Here:");
  await select(editor, "Here: ", 0, "end");
  await clip(editor, "paste");
  await comments(page, "one: Echo in 2");
  const pasted = await stored(page);
  await undo(page);
  await back(page, cut);
  await undo(page); // the first section has left the screen: its cut is not taken back from here (K6.3)
  await page.waitForTimeout(300);
  await back(page, cut);
  await redo(page);
  await back(page, pasted);
  await page.reload();
  await expect(editor).toBeVisible();
  await back(page, pasted);
});

test("Scroll through sections, the cut section far off the screen: its cut waits until it is shown again", async ({ page }) => {
  const filler = Array.from({ length: 38 }, (_, i) => [p(`Filler ${i + 2}. `.repeat(20))]);
  await seed(page, [FIRST, ...filler, HERE], { scroll: true });
  const one = editorOf(page, "Writing editor, Section 1"), last = editorOf(page, "Writing editor, Section 40");
  await comment(page, one, "one", "Echo");
  await page.reload();
  await expect(one).toBeVisible();
  const start = await stored(page);
  await selectFrom(one, "Say", "now. ");
  await clip(one, "cut");
  await comments(page, "one: lost in 1");
  const cut = await stored(page);
  await row(page, 40).click();
  await expect(last).toBeVisible();
  await expect(one).toHaveCount(0);
  await select(last, "Here: ", 0, "end");
  await clip(last, "paste");
  await comments(page, "one: Echo in 40");
  const pasted = await stored(page);

  await undo(page);
  await back(page, cut);
  await undo(page); // the cut is a step of a section that is not on screen: left alone (K6.3)
  await page.waitForTimeout(300);
  await back(page, cut);
  await row(page, 1).click();
  await expect(one).toBeVisible();
  await undo(page);
  await back(page, start);
  await redo(page);
  await back(page, cut);
  await row(page, 40).click();
  await expect(last).toBeVisible();
  await redo(page);
  await back(page, pasted);
  await page.reload();
  await expect(one).toBeVisible();
  await back(page, pasted);
});

test("one section with two equal passages: Undo and Redo move the comment between lost and the pasted place", async ({ page }) => {
  const [editor] = await seed(page, [[p("Say Echo now."), p("Say Echo now."), p("End: ")]]);
  await comment(page, editor, "one", "Echo");
  const start = await stored(page);
  await select(editor, "Say Echo now.");
  await clip(editor, "cut");
  await comments(page, "one: lost in 1");
  const cut = await stored(page);
  await select(editor, "End: ", 0, "end");
  await clip(editor, "paste");
  await comments(page, "one: Echo in 1");
  const pasted = await stored(page);
  expect(pasted.text).toEqual(["Say Echo now. / End: Say Echo now."]);
  await walk(page, [start, cut, pasted]);
  // It is the pasted passage that has it: take that one away and the comment goes with it.
  await select(editor, "Say Echo now.", 1);
  await page.keyboard.press("Backspace");
  await comments(page, "one: lost in 1");
});

for (const [view, paste] of [["Scroll through sections", "plain"], ["Scroll through sections", "a footnote's"], ["two panes", "plain"]] as const)
  test(`${view}, the first edit of a section holding a repair, ${paste} paste: the comment follows`, async ({ page }) => {
    const word = sampleById("word-footnote");
    const words = "First paragraph with a footnote.";
    const scroll = view !== "two panes";
    const [one, two] = await seed(page, [[p(words), p("Tail.")], [p("Here: "), list("a list item")]], { scroll, split: !scroll });
    await comment(page, one, "one", "paragraph");
    const start = await stored(page);
    await select(one, words);
    await clip(one, "cut");
    await comments(page, "one: lost in 1");
    const cut = await stored(page);
    await select(two, "Here: ", 0, "end");
    await clip(two, "paste", paste === "plain" ? {} : { give: word });
    await comments(page, "one: paragraph in 2");
    const pasted = await stored(page);
    expect(pasted.text[1]).toContain(`Here: ${words}`);
    expect(pasted.notes).toEqual(paste === "plain" ? [] : ["First footnote text from Word."]);
    // One Undo takes the paste, its note and the move back, the next one the cut, in the same editors: a section drawn
    // again has no typing left to undo, and the second press then took the comment away.
    for (const editor of [one, two]) await editor.evaluate((el: any) => { el.drawnOnce = true; });
    await walk(page, [start, cut, pasted]);
    for (const editor of [one, two]) expect(await editor.evaluate((el: any) => el.drawnOnce)).toBe(true);
  });

test("two cells cut, a comment in one, pasted into another table: the comment follows", async ({ page }) => {
  const [editor] = await seed(page, [[table(["one Echo", "two"]), p("between"), table(["x", "y"]), p()]]);
  await comment(page, editor, "one", "Echo");
  const start = await stored(page);
  await selectCells(editor, 0, 1);
  await clip(editor, "cut");
  await comments(page, "one: lost in 1");
  const cut = await stored(page);
  await select(editor, "x", 0, "start");
  await clip(editor, "paste");
  await comments(page, "one: Echo in 1");
  await expect(editor.locator("table").nth(1)).toContainText("one Echo");
  await walk(page, [start, cut, await stored(page)]);
});

test("words cut in a cell and pasted outside the table take their comment", async ({ page }) => {
  const [editor] = await seed(page, [[table(["one Echo here", "two"]), p("Out: ")]]);
  await comment(page, editor, "one", "Echo");
  const start = await stored(page);
  await select(editor, "one Echo here");
  await clip(editor, "cut");
  await comments(page, "one: lost in 1");
  const cut = await stored(page);
  await select(editor, "Out: ", 0, "end");
  await clip(editor, "paste");
  await comments(page, "one: Echo in 1");
  await walk(page, [start, cut, await stored(page)]);
});

test("a paste a table refuses leaves the comment lost and the cut unused", async ({ page }) => {
  // The table of tables.test.ts where no cells can be pasted at H0, beside a cell that spans 49 rows.
  const cell = (words: string, type = "tableCell", attrs = {}) => ({ type, attrs, content: [p(words)] });
  const stuck = { type: "table", content: [
    { type: "tableRow", content: [cell("H0", "tableHeader"), cell("H1", "tableHeader", { rowspan: 49 })] },
    ...Array.from({ length: 48 }, (_, i) => ({ type: "tableRow", content: [cell(`r${i + 1}`)] })),
    { type: "tableRow", content: [cell("L0"), cell("L1")] },
  ] };
  const [left, right] = await seed(page, [[table(["one Echo", "two"], ["three", "four"]), p()], [table(["F0", "F1", "F2"], ["f0", "f1", "f2"]), stuck, p()]], { split: true });
  await comment(page, left, "one", "Echo");
  await selectCells(left, 0, 3);
  await clip(left, "cut");
  await comments(page, "one: lost in 1");
  const cut = await stored(page);
  await select(right, "H0", 0, "start");
  await clip(right, "paste");
  await expect(page.locator(".notice")).toContainText("Nothing was pasted");
  await back(page, cut);
  await left.evaluate((el: any) => el.editor.commands.focus("end"));
  await editorCaughtUp(left);
  await clip(left, "paste");
  await comments(page, "one: Echo in 1");
});

test("two paragraphs cut: comments inside move, one only partly inside stays with what it keeps", async ({ page }) => {
  const [left, right] = await seed(page, [[p("Alpha Bravo"), p("Charlie Delta")], HERE], { split: true });
  await comment(page, left, "one", "Bravo");
  await comment(page, left, "two", "Delta");
  await comment(page, left, "three", "vo", 0, "Cha");
  const start = await stored(page);
  await selectFrom(left, "Bravo", "Charlie D");
  await clip(left, "cut");
  await comments(page, "one: lost in 1", "two: elta in 1", "three: lost in 1");
  const cut = await stored(page);
  await select(right, "Here: ", 0, "end");
  await clip(right, "paste");
  await comments(page, "one: Bravo in 2", "two: elta in 1", "three: vo\nCha in 2");
  await walk(page, [start, cut, await stored(page)]);
});

test("two comments on the same words, and a footnote mark among them, all go", async ({ page }) => {
  const mark = { type: "footnoteReference", attrs: { id: "n1" } };
  const [left, right] = await seed(page, [[{ type: "paragraph", content: [{ type: "text", text: "Say Echo" }, mark, { type: "text", text: " now. Tail." }] }], HERE],
    { split: true, extra: { research: { sources: [], notes: [], footnotes: [{ id: "n1", text: "A note" }] } } });
  await comment(page, left, "one", "Echo");
  await comment(page, left, "two", "Echo");
  await comment(page, left, "over", "Say", 0, " now");
  await selectFrom(left, "Say", " now. ");
  await clip(left, "cut");
  await comments(page, "one: lost in 1", "two: lost in 1", "over: lost in 1");
  const cut = await stored(page);
  await select(right, "Here: ", 0, "end");
  await clip(right, "paste");
  await comments(page, "one: Echo in 2", "two: Echo in 2", "over: Say Echo now in 2");
  const pasted = await stored(page);
  // The paste only: what Undo of the cut itself gives a comment with a note mark among its words is C2's, not this card's.
  await undo(page);
  await back(page, cut);
  await redo(page);
  await back(page, pasted);
});

test("paste without formatting moves the comment too", async ({ page }) => {
  const [left, right] = await seed(page, [FIRST, HERE], { split: true });
  await comment(page, left, "one", "Echo");
  const start = await stored(page);
  await selectFrom(left, "Say", "now. ");
  await clip(left, "cut");
  await comments(page, "one: lost in 1");
  const cut = await stored(page);
  await select(right, "Here: ", 0, "end");
  await clip(right, "paste", { plain: true });
  await comments(page, "one: Echo in 2");
  await walk(page, [start, cut, await stored(page)]);
});

test("pasted in the wrong place, taken back, pasted in the right one: the comment follows there too", async ({ page }) => {
  const [left, right] = await seed(page, [[p("Say Echo now. Tail."), p("End: ")], HERE], { split: true });
  await comment(page, left, "one", "Echo");
  const start = await stored(page);
  await select(left, "Say Echo now. ");
  await clip(left, "cut");
  await comments(page, "one: lost in 1");
  const cut = await stored(page);
  await select(right, "Here: ", 0, "end");
  await clip(right, "paste");
  await comments(page, "one: Echo in 2");
  await undo(page);
  await back(page, cut);
  await select(left, "End: ", 0, "end");
  await clip(left, "paste");
  await comments(page, "one: Echo in 1");
  await walk(page, [start, cut, await stored(page)]);
});

/** Chooses new words for the one comment, with its card's own button. */
async function attachByHand(page: Page, editor: Locator, words: string) {
  const card = page.getByRole("article", { name: /^Comment on/ });
  await card.click();
  await select(editor, words);
  await card.getByRole("button", { name: "Attach to selection" }).click();
  await comments(page, `one: ${words} in 2`);
}

test("a comment attached to another passage by hand, and lost there, stays there when the old cut is pasted again", async ({ page }) => {
  const [first, second] = await seed(page, [[p("Say Echo now.")], [p("First here, other here.")]], { scroll: true });
  await comment(page, first, "one", "Echo");
  await select(first, "Echo");
  await clip(first, "cut");
  await comments(page, "one: lost in 1");
  await select(second, "First ", 0, "end");
  await clip(second, "paste");
  await comments(page, "one: Echo in 2");
  await select(second, "Echo");
  await page.keyboard.press("Backspace");
  await comments(page, "one: lost in 2");
  await attachByHand(page, second, "other");
  await select(second, "other");
  await page.keyboard.press("Backspace");
  await comments(page, "one: lost in 2");
  await select(first, "now.", 0, "end");
  await clip(first, "paste");
  await expect.poll(async () => (await stored(page)).text[0]).toBe("Say  now.Echo");
  await comments(page, "one: lost in 2");
});

test("attached by hand after the paste, both taken back: the next paste moves the comment again", async ({ page }) => {
  const [first, second] = await seed(page, [[p("Say Echo now.")], [p("First here, other here.")]], { scroll: true });
  await comment(page, first, "one", "Echo");
  await select(first, "Echo");
  await clip(first, "cut");
  await comments(page, "one: lost in 1");
  await select(second, "First ", 0, "end");
  await clip(second, "paste");
  await comments(page, "one: Echo in 2");
  await select(second, "Echo");
  await page.keyboard.press("Backspace");
  await comments(page, "one: lost in 2");
  await attachByHand(page, second, "other");
  await second.focus();
  await undo(page);
  await comments(page, "one: lost in 2");
  await undo(page);
  await comments(page, "one: Echo in 2");
  await undo(page);
  await comments(page, "one: lost in 1");
  await select(first, "now.", 0, "end");
  await clip(first, "paste");
  await comments(page, "one: Echo in 1");
});

test("one cut moves the comment once: a second paste takes nothing", async ({ page }) => {
  const [left, right] = await seed(page, [FIRST, HERE], { split: true });
  await comment(page, left, "one", "Echo");
  const start = await stored(page);
  await selectFrom(left, "Say", "now. ");
  await clip(left, "cut");
  await comments(page, "one: lost in 1");
  const cut = await stored(page);
  await select(right, "Here: ", 0, "end");
  await clip(right, "paste");
  await comments(page, "one: Echo in 2");
  const pasted = await stored(page);
  await select(left, "Tail.", 0, "end");
  await clip(left, "paste");
  await expect.poll(async () => (await stored(page)).text[0]).toBe("Tail.Say Echo now.");
  const twice = await stored(page);
  expect(twice.comments).toEqual(["one: Echo in 2"]);
  await walk(page, [start, cut, pasted, twice]);
});

test("copy and paste leaves the one comment where it is; any copy after a cut ends the ticket", async ({ page }) => {
  const [left, right] = await seed(page, [[p("Say Echo now. Tail Echo.")], HERE], { split: true });
  await comment(page, left, "one", "Echo");
  await select(left, "Echo");
  await clip(left, "copy");
  await select(right, "Here: ", 0, "end");
  await clip(right, "paste");
  await expect.poll(async () => (await stored(page)).text[1]).toBe("Here: Echo");
  await comments(page, "one: Echo in 1");

  // The same words copied after the cut: what is pasted then is the copy.
  await select(left, "Echo");
  await clip(left, "cut");
  await comments(page, "one: lost in 1");
  await select(left, "Echo");
  await clip(left, "copy");
  await select(right, "Here: Echo", 0, "end");
  await clip(right, "paste");
  await expect.poll(async () => (await stored(page)).text[1]).toBe("Here: EchoEcho");
  await comments(page, "one: lost in 1");
});

test("a copy somewhere else in the window ends the ticket too", async ({ page }) => {
  const [editor] = await seed(page, [FIRST]);
  await comment(page, editor, "one", "Echo");
  await select(editor, "Echo");
  await clip(editor, "cut");
  await comments(page, "one: lost in 1");
  await row(page, 1).evaluate((el) => el.dispatchEvent(new ClipboardEvent("copy", { bubbles: true, cancelable: true })));
  await select(editor, "Tail.", 0, "end");
  await clip(editor, "paste");
  await expect.poll(async () => (await stored(page)).text[0]).toBe("Say  now. Tail.Echo");
  await comments(page, "one: lost in 1");
});

test("other words leave the comment lost, and the cut is still good for the right ones", async ({ page }) => {
  const [editor] = await seed(page, [[p("Say Echo now."), p("A: "), p("B: ")]]);
  await comment(page, editor, "one", "Echo");
  await select(editor, "Echo");
  await clip(editor, "cut");
  await comments(page, "one: lost in 1");
  await editor.evaluate((el) => { (window as any).__cut = (window as any).__clip; });
  await select(editor, "A: ", 0, "end");
  await clip(editor, "paste", { give: { text: "Echoes" } });
  await expect.poll(async () => (await stored(page)).text[0]).toContain("Echoes");
  await comments(page, "one: lost in 1");
  await editor.evaluate(() => { (window as any).__clip = (window as any).__cut; });
  await select(editor, "B: ", 0, "end");
  await clip(editor, "paste");
  await comments(page, "one: Echo in 1");
});

test("cut, Undo, paste moves nothing", async ({ page }) => {
  const [editor] = await seed(page, [[p("Say Echo now."), p("A: ")]]);
  await comment(page, editor, "one", "Echo");
  const start = await stored(page);
  await select(editor, "Echo");
  await clip(editor, "cut");
  await comments(page, "one: lost in 1");
  await undo(page);
  await back(page, start);
  await select(editor, "A: ", 0, "end");
  await clip(editor, "paste");
  await expect.poll(async () => (await stored(page)).text[0]).toBe("Say Echo now. / A: Echo");
  await comments(page, "one: Echo in 1");
  await select(editor, "Echo", 0);
  await page.keyboard.press("Backspace"); // the first one still has it
  await comments(page, "one: lost in 1");
});

test("of two equal passages, one deleted before, only the cut one's comment moves", async ({ page }) => {
  const [left, right] = await seed(page, [[p("Say Echo now."), p("Say Echo now.")], HERE], { split: true });
  await comment(page, left, "kept", "Echo");
  await comment(page, left, "gone", "Echo", 1);
  await select(left, "Say Echo now.", 1);
  await page.keyboard.press("Backspace");
  await comments(page, "kept: Echo in 1", "gone: lost in 1");
  const start = await stored(page);
  await select(left, "Say Echo now.");
  await clip(left, "cut");
  await comments(page, "kept: lost in 1", "gone: lost in 1");
  const cut = await stored(page);
  await select(right, "Here: ", 0, "end");
  await clip(right, "paste");
  await comments(page, "kept: Echo in 2", "gone: lost in 1");
  await walk(page, [start, cut, await stored(page)]);
});

test("moved, then its letters deleted where it went: Undo brings it back there", async ({ page }) => {
  const [left, right] = await seed(page, [FIRST, HERE], { split: true });
  await comment(page, left, "one", "Echo");
  await selectFrom(left, "Say", "now. ");
  await clip(left, "cut");
  await select(right, "Here: ", 0, "end");
  await clip(right, "paste");
  await comments(page, "one: Echo in 2");
  const pasted = await stored(page);
  await select(right, "Echo", 0, "end");
  for (let i = 0; i < 4; i++) await page.keyboard.press("Backspace");
  await comments(page, "one: lost in 2");
  await undo(page);
  await back(page, pasted);
});
