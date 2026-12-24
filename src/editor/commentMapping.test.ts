import { afterEach, describe, expect, it } from "vitest";
import { Editor, getSchema, type JSONContent } from "@tiptap/core";
import { Fragment, Slice, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import { closeHistory, history, redo, undo } from "@tiptap/pm/history";
import { ReplaceAroundStep, StepMap, dropPoint } from "@tiptap/pm/transform";
import { CellSelection, handlePaste, mergeCells } from "@tiptap/pm/tables";
import { type Annotation, type Project, validateProject } from "../model";
import { replaceInProject } from "../organization/replaceAll";
import { mergeEntries, splitEntry } from "../organization/splitMerge";
import { documentExtensions } from "./extensions";
import { mapAt, mapSpan } from "./commentMapping";
import { forgetProject, recall } from "./commentMemory";
import { createCommentAnchor, matchingRanges, migrateLegacyCommentAnchor, resolveCommentAnchor, withCommentRevisions } from "./commentAnchors";

const schema = getSchema(documentExtensions());
const P = "11111111-1111-4111-8111-111111111111";
const S = "22222222-2222-4222-8222-222222222222";
const STAMP = "2026-12-22T12:00:00.000Z";
const text = (value: string): JSONContent => ({ type: "text", text: value });
const para = (value: string): JSONContent => ({ type: "paragraph", ...(value ? { content: [text(value)] } : {}) });
const docOf = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });
const cell = (value: string): JSONContent => ({ type: "tableCell", content: [para(value)] });

/** Where the first text node that holds `words` has them. */
function find(doc: ProseMirrorNode, words: string): number {
  let at = -1;
  doc.descendants((n, pos) => { if (at < 0 && n.isText && n.text!.includes(words)) at = pos + n.text!.indexOf(words); });
  if (at < 0) throw new Error(`no "${words}"`);
  return at;
}

/** A project of one section at revision 4, one comment on [from, to), and the section's editor state. */
function start(content: JSONContent, from: number, to: number) {
  const doc = schema.nodeFromJSON(content);
  const annotation: Annotation = {
    id: "c", entryId: S, quote: doc.textBetween(from, to, "\n"), text: "Check", resolved: false, createdAt: STAMP,
    kind: "comment", anchor: createCommentAnchor(doc, from, to, 4)!,
  };
  const project = {
    id: P, title: "C1", createdAt: STAMP, updatedAt: STAMP, revision: 1, order: [S],
    entries: [{ id: S, kind: "section", title: "One", content, contentRevision: 4, text: "", updatedAt: STAMP, origin: null }],
    annotations: [annotation],
  } as Project;
  return { state: EditorState.create({ doc }), project };
}
/** One change as the app hands it on: the new content with its own transaction. */
function change(now: { state: EditorState; project: Project }, edit: (tr: Transaction) => Transaction) {
  const transaction = edit(now.state.tr);
  const next = { ...now.project, entries: now.project.entries.map((e) => e.id === S ? { ...e, content: transaction.doc.toJSON() } : e) };
  return { state: now.state.apply(transaction), project: withCommentRevisions(now.project, next, { entryId: S, transaction }) };
}
const comment = (now: { project: Project }) => now.project.annotations![0];
/** The words an attached comment is on, as the app finds them; null when it is on none. */
function words(now: { state: EditorState; project: Project }) {
  const range = resolveCommentAnchor(comment(now), now.state.doc);
  if (range) expect(comment(now).quote).toBe(now.state.doc.textBetween(range.from, range.to, "\n"));
  return range && comment(now).quote;
}
function expectLost(now: { state: EditorState; project: Project }, at: number, quote: string) {
  const { anchor, quote: kept } = comment(now);
  expect({ status: anchor!.status, lost: anchor!.lost, from: anchor!.from, to: anchor!.to, kept })
    .toEqual({ status: "detached", lost: true, from: at, to: at, kept: quote });
  expect(anchor!.entryRevision).toBe(now.project.entries[0].contentRevision);
  expect(resolveCommentAnchor(comment(now), now.state.doc)).toBeNull();
  expect(() => validateProject(structuredClone(now.project))).not.toThrow();
}
/** "Say Echo now." with the comment on Echo, at 5 to 9. */
const echo = () => start(docOf(para("Say Echo now.")), 5, 9);

describe("C1: a comment stays on the words that remain", () => {
  it("Backspace at the end leaves Ech, Delete at the start leaves cho", () => {
    expect(words(change(echo(), (tr) => tr.delete(8, 9)))).toBe("Ech");
    expect(words(change(echo(), (tr) => tr.delete(5, 6)))).toBe("cho");
    expect(words(change(echo(), (tr) => tr.delete(6, 8)))).toBe("Eo");
  });

  it("a cut that takes part of it leaves the rest, whichever side it comes from", () => {
    expect(words(change(echo(), (tr) => tr.delete(1, 7)))).toBe("ho");
    expect(words(change(echo(), (tr) => tr.delete(7, 13)))).toBe("Ec");
  });

  it("words put in inside it belong to it; at either edge they stay outside", () => {
    expect(words(change(echo(), (tr) => tr.insertText("XY", 7)))).toBe("EcXYho");
    expect(words(change(echo(), (tr) => tr.insertText("XY", 6, 8)))).toBe("EXYo");
    expect(words(change(echo(), (tr) => tr.insertText("XY", 5)))).toBe("Echo");
    expect(words(change(echo(), (tr) => tr.insertText("XY", 9)))).toBe("Echo");
  });

  it("typing over one end of it leaves the other end, not the new words, exactly at the edge or past it", () => {
    expect(words(change(echo(), (tr) => tr.insertText("XY", 5, 7)))).toBe("ho");
    expect(words(change(echo(), (tr) => tr.insertText("XY", 4, 7)))).toBe("ho");
    expect(words(change(echo(), (tr) => tr.insertText("XY", 7, 9)))).toBe("Ec");
    expect(words(change(echo(), (tr) => tr.insertText("XY", 7, 10)))).toBe("Ec");
  });

  it("deleting or typing over all of it makes it lost at its spot, never attached to the new words", () => {
    expectLost(change(echo(), (tr) => tr.delete(5, 9)), 5, "Echo");
    expectLost(change(echo(), (tr) => tr.insertText("Wolf", 5, 9)), 5, "Echo");
    expectLost(change(echo(), (tr) => tr.insertText("Echo", 5, 9)), 5, "Echo");
    expectLost(change(echo(), (tr) => tr.insertText("Wolf", 3, 11)), 3, "Echo");
  });

  it("a shorter comment that then goes keeps the words it had left", () => {
    let now = change(echo(), (tr) => tr.delete(8, 9));
    now = change(now, (tr) => tr.delete(5, 8));
    expectLost(now, 5, "Ech");
  });

  it("does not take the only other place with the same words", () => {
    const now = start(docOf(para("Echo gap Echo")), 1, 5);
    expectLost(change(now, (tr) => tr.delete(1, 5)), 1, "Echo");
  });

  it("nothing but a space or a paragraph break left counts as gone", () => {
    const pair = start(docOf(para("one two")), 1, 8);
    expectLost(change(pair, (tr) => tr.delete(5, 8).delete(1, 4)), 1, "one two");
    let split = start(docOf(para("one"), para("two")), 1, 9);
    split = change(split, (tr) => tr.delete(1, 4));
    expect(words(split)).toBe("two");
    expectLost(change(split, (tr) => tr.delete(3, 6)), 3, "two");
  });

  it("every word replaced one by one in a single change (Replace all) is lost, not left on the new words", () => {
    const now = start(docOf(para("cat cat cat")), 1, 12);
    expectLost(change(now, (tr) => {
      for (const at of [9, 5, 1]) tr.insertText("dog", at, at + 3);
      return tr;
    }), 1, "cat cat cat");
  });

  it("some of its words replaced: it ends on its own words, new ones in between stay inside", () => {
    const cats = () => start(docOf(para("cat cow cat")), 1, 12);
    const swap = (at: number[]) => words(change(cats(), (tr) => { for (const a of at) tr.insertText("dog", a, a + 3); return tr; }));
    expect(swap([5])).toBe("cat dog cat");
    expect(swap([9, 5])).toBe("cat ");
    expect(swap([5, 1])).toBe(" cat");
  });

  it("a paste over the cells it spans is lost, not left on the middle cell's new words", () => {
    const content = docOf({ type: "table", content: [{ type: "tableRow", content: [cell("aa"), cell("bb"), cell("cc")] }] }, para("after"));
    const doc = schema.nodeFromJSON(content);
    const now = start(content, find(doc, "aa"), find(doc, "cc") + 2);
    const over = change(now, (tr) => {
      for (const [old, fresh] of [["aa", "xx"], ["bb", "yy"], ["cc", "zz"]]) {
        const at = find(tr.doc, old);
        tr.insertText(fresh, at, at + 2);
      }
      return tr;
    });
    expect(comment(over).anchor).toMatchObject({ status: "detached", lost: true });
  });

  it("a split inside a comment over several paragraphs, and joining paragraphs, keep it attached", () => {
    const three = start(docOf(para("first one"), para("second"), para("third one")), 7, 25);
    expect(comment(three).quote).toBe("one\nsecond\nthird");
    expect(words(change(three, (tr) => tr.split(15)))).toBe("one\nsec\nond\nthird");
    expect(words(change(three, (tr) => tr.join(11)))).toBe("onesecond\nthird");
    expect(words(change(three, (tr) => tr.delete(9, 14)))).toBe("oncond\nthird");
    const second = start(docOf(para("first"), para("Echo here")), 8, 12);
    expect(words(change(second, (tr) => tr.join(7)))).toBe("Echo");
  });

  it("bold on part of it changes nothing", () => {
    expect(words(change(echo(), (tr) => tr.addMark(5, 7, schema.marks.bold.create())))).toBe("Echo");
  });
});

describe("C1: the spot of a lost comment follows every later change", () => {
  it("through the later steps of the same change", () => {
    expectLost(change(echo(), (tr) => tr.delete(5, 9).insertText("Oh, ", 1)), 9, "Echo");
    expectLost(change(echo(), (tr) => tr.delete(5, 9).delete(1, 3)), 3, "Echo");
    expectLost(change(echo(), (tr) => tr.delete(5, 9).insertText("Oh, ", 1).delete(1, 3)), 7, "Echo");
  });

  it("through later changes; words typed at the spot go after it", () => {
    let now = change(echo(), (tr) => tr.delete(5, 9));
    now = change(now, (tr) => tr.insertText("Oh, ", 1));
    expectLost(now, 9, "Echo");
    now = change(now, (tr) => tr.insertText("Wolf", 9));
    expectLost(now, 9, "Echo");
    now = change(now, (tr) => tr.delete(1, 5));
    expectLost(now, 5, "Echo");
    now = change(now, (tr) => tr.delete(1, 11));
    expectLost(now, 1, "Echo");
  });

  it("a spot nothing carried is not trusted: the comment is plainly detached and the key is gone", () => {
    const lost = change(echo(), (tr) => tr.delete(5, 9));
    const plain = (now: { project: Project }) => {
      const { anchor } = comment(now);
      expect(anchor!.status).toBe("detached");
      expect(anchor).not.toHaveProperty("lost");
      expect(() => validateProject(structuredClone(now.project))).not.toThrow();
    };
    // An older stamp.
    const older = { ...lost, project: { ...lost.project, annotations: [{ ...comment(lost), anchor: { ...comment(lost).anchor!, entryRevision: 3 } }] } };
    plain(change(older, (tr) => tr.insertText("Oh, ", 1)));
    // A spot outside the text.
    const outside = { ...lost, project: { ...lost.project, annotations: [{ ...comment(lost), anchor: { ...comment(lost).anchor!, from: 900, to: 900 } }] } };
    plain(change(outside, (tr) => tr.insertText("Oh, ", 1)));
    // A change without its steps, and a deleted section.
    const other = { ...lost.project, entries: [{ ...lost.project.entries[0], content: docOf(para("Other text")) }] };
    plain({ project: withCommentRevisions(lost.project, other) });
    plain({ project: withCommentRevisions(lost.project, { ...lost.project, order: [], entries: [] }) });
  });

  it("splitting or merging the section keeps the comment, plainly detached (Ruling)", () => {
    const lost = change(echo(), (tr) => tr.delete(5, 9));
    const split = splitEntry(lost.project, S, 3, "Two");
    expect(withCommentRevisions(lost.project, split).annotations![0].anchor).not.toHaveProperty("lost");
    expect(split.annotations![0].anchor).toMatchObject({ status: "detached", entryRevision: 6 });
    expect(split.annotations![0].anchor).not.toHaveProperty("lost");
    const merged = mergeEntries(split, split.order[0], split.order[1]);
    expect(merged.annotations![0].anchor).not.toHaveProperty("lost");
    expect(() => validateProject(structuredClone(split))).not.toThrow();
    // Its spot moves with neither: lost in the second of two sections, then merged into the first.
    const first = { ...lost.project.entries[0], id: P };
    const two = { ...lost.project, order: [P, S], entries: [first, ...lost.project.entries] };
    expect(mergeEntries(two, P, S).annotations![0]).toMatchObject({ entryId: P, anchor: { status: "detached" } });
    expect(mergeEntries(two, P, S).annotations![0].anchor).not.toHaveProperty("lost");
  });
});

// Every letter of the section is a different one and every letter put in is "#", so each can be told apart afterwards.
it("C1: 1000 random changes of several steps: only its own letters at its ends, all that are left inside, lost only when none is", () => {
  let seed = 7;
  const random = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  const seen = { attached: 0, lost: 0 };
  for (let round = 0; round < 1000; round++) {
    const content = docOf(para(LETTERS.slice(0, 13)), para(LETTERS.slice(13, 26)), para(LETTERS.slice(26, 39)), para(LETTERS.slice(39)));
    const doc = schema.nodeFromJSON(content);
    const first = random(40);
    const own = LETTERS.slice(first, first + 1 + random(5));
    const at = (d: ProseMirrorNode, letter: string) => find(d, letter);
    const now = start(content, at(doc, own[0]), at(doc, own[own.length - 1]) + 1);
    const after = change(now, (tr) => {
      for (let step = 0; step <= random(6); step++) {
        const from = 1 + random(tr.doc.content.size - 1);
        const to = Math.min(tr.doc.content.size - 1, from + random(22));
        const kind = random(4);
        if (kind === 0) tr.insertText("#".repeat(1 + random(3)), at(doc, "A") + random(3));
        else if (kind === 1 && tr.doc.resolve(from).parent.isTextblock) tr.insertText("##", from);
        else if (kind === 2 && tr.doc.resolve(from).parent.isTextblock) tr.split(from);
        else if (tr.doc.resolve(from).parent.isTextblock && tr.doc.resolve(to).parent.isTextblock) {
          if (random(2)) tr.delete(from, to);
          else tr.insertText("##", from, to);
        }
      }
      return tr;
    });
    if (after.state.doc.eq(now.state.doc)) continue;
    const all = after.state.doc.textContent;
    const left = [...own].filter((letter) => all.includes(letter)).join("");
    if (left) {
      const quote = words(after);
      expect(quote, `round ${round}`).not.toBeNull();
      expect(quote!.replace(/[#\n]/g, "")).toBe(left);
      expect([quote![0], quote![quote!.length - 1]]).toEqual([left[0], left[left.length - 1]]);
      seen.attached++;
    } else {
      expect(comment(after).anchor, `round ${round}`).toMatchObject({ status: "detached", lost: true });
      const spot = comment(after).anchor!.from;
      // Its spot is between the nearest letters left of what stood before it and after it.
      const before = [...LETTERS.slice(0, first)].filter((letter) => all.includes(letter)).pop();
      const next = [...LETTERS.slice(first + own.length)].find((letter) => all.includes(letter));
      if (before) expect(spot).toBeGreaterThan(at(after.state.doc, before));
      if (next) expect(spot).toBeLessThanOrEqual(at(after.state.doc, next));
      seen.lost++;
    }
  }
  expect(Math.min(seen.attached, seen.lost)).toBeGreaterThan(50);
});

it("C1: Replace in project never rewrites the words of a lost comment", () => {
  const lost = change(start(docOf(para("Say Echo now.")), 5, 9), (tr) => tr.delete(5, 9));
  const elsewhere = { ...lost.project.entries[0], id: P, content: docOf(para("Echo")), text: "Echo" };
  const two = { ...lost.project, order: [S, P], entries: [...lost.project.entries, elsewhere] };
  const { project, replaced } = replaceInProject(two, "Echo", "Wolf", { caseSensitive: false, wholeWord: false });
  expect(replaced).toBe(1);
  expect(withCommentRevisions(two, project).annotations![0]).toEqual(comment(lost));
});

describe("C1: mapSpan and mapAt", () => {
  it("take one step map or a whole mapping", () => {
    expect(mapSpan({ from: 5, to: 9 }, new StepMap([5, 4, 0]))).toEqual({ lost: true, at: 5 });
    expect(mapSpan({ from: 5, to: 9 }, new StepMap([8, 1, 0]))).toEqual({ from: 5, to: 8 });
    expect(mapSpan({ from: 5, to: 9 }, new StepMap([1, 0, 3]))).toEqual({ from: 8, to: 12 });
    // Typed over one end, exactly at the edge: StepMap.map ignores the side there and would take the new words in.
    expect(mapSpan({ from: 5, to: 9 }, new StepMap([5, 2, 3]))).toEqual({ from: 8, to: 10 });
    expect(mapSpan({ from: 5, to: 9 }, new StepMap([7, 2, 3]))).toEqual({ from: 5, to: 7 });
    expect(mapSpan({ from: 5, to: 9 }, new StepMap([5, 4, 3]))).toEqual({ lost: true, at: 5 });
    const { mapping } = echo().state.tr.delete(5, 9).insertText("abc", 1);
    expect(mapSpan({ from: 5, to: 9 }, mapping)).toEqual({ lost: true, at: 8 });
    expect(mapSpan({ from: 5, to: 9 }, mapping.slice(1))).toEqual({ from: 8, to: 12 });
    expect(mapAt(5, mapping)).toBe(8);
    expect(mapAt(5, new StepMap([5, 0, 4]))).toBe(5);
  });

  it("an empty quote is found nowhere, and a legacy comment without words still gets a detached anchor", () => {
    const doc = echo().state.doc;
    expect(matchingRanges(doc, "")).toEqual([]);
    expect(matchingRanges(doc, "Echo")).toEqual([{ from: 5, to: 9 }]);
    const legacy: Annotation = { ...comment(echo()), quote: "", anchor: undefined };
    expect(migrateLegacyCommentAnchor(legacy, doc, 4).anchor).toMatchObject({ status: "detached", from: 0, to: 0 });
  });
});

// The same ways of changing text as the app's editor has them, with its document plugins, headless.
describe("C1: the editor's own commands", () => {
  const editors: Editor[] = [];
  afterEach(() => { for (const e of editors.splice(0)) e.destroy(); });
  function open(content: JSONContent, quote: string) {
    const editor = new Editor({ element: null, extensions: documentExtensions({ smart: true }), content });
    editors.push(editor);
    editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
    const from = find(editor.schema.nodeFromJSON(content), quote);
    let { project } = start(content, from, from + quote.length);
    editor.on("update", ({ transaction }) => {
      if (!transaction.docChanged) return;
      const next = { ...project, entries: [{ ...project.entries[0], content: editor.getJSON() }] };
      project = withCommentRevisions(project, next, { entryId: S, transaction });
    });
    return { editor, at: from, now: () => ({ state: editor.state, project }) };
  }
  const select = (editor: Editor, from: number, to = from) =>
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, from, to)));

  // R03 8.1. What it showed: Return is an insertion, so a comment always stayed attached across the new paragraph; with
  // a selection inside the words the old rule detached it (the deletion comes first), and now the rest stays. In a list
  // item the item is split the same way.
  it("Return inside the words, with a selection inside them, and in a list item", () => {
    const plain = open(docOf(para("Say Echo now.")), "Echo");
    select(plain.editor, plain.at + 2);
    plain.editor.commands.splitBlock();
    expect(plain.editor.state.doc.childCount).toBe(2);
    expect(words(plain.now())).toBe("Ec\nho");

    const selected = open(docOf(para("Say Echo now.")), "Echo");
    select(selected.editor, selected.at + 1, selected.at + 3);
    selected.editor.commands.splitBlock();
    expect(words(selected.now())).toBe("E\no");

    const list = open(docOf({ type: "bulletList", content: [{ type: "listItem", content: [para("Say Echo now.")] }] }, para("end")), "Echo");
    select(list.editor, list.at + 2);
    list.editor.commands.splitListItem("listItem");
    expect(list.editor.state.doc.firstChild!.childCount).toBe(2);
    expect(words(list.now())).toBe("Ec\nho");
  });

  it("the paragraph becomes a heading, a list or a quote and back: the comment stays on its words", () => {
    for (const run of [
      (e: Editor) => e.commands.toggleHeading({ level: 2 }),
      (e: Editor) => e.commands.toggleBulletList(),
      (e: Editor) => e.commands.toggleBlockquote(),
    ]) {
      const s = open(docOf(para("Say Echo now."), para("end")), "Echo");
      select(s.editor, s.at);
      run(s.editor);
      expect(words(s.now())).toBe("Echo");
      run(s.editor);
      expect(words(s.now())).toBe("Echo");
    }
  });

  it("cut and paste elsewhere, and dragging the words, leave it lost at its old place", () => {
    const s = open(docOf(para("Say Echo now."), para("end")), "Echo");
    select(s.editor, s.at, s.at + 4);
    s.editor.commands.deleteSelection();
    s.editor.view.dispatch(s.editor.state.tr.insertText("Echo", s.editor.state.doc.content.size - 1));
    expectLost(s.now(), s.at, "Echo");
    const d = open(docOf(para("Say Echo now."), para("end")), "Echo");
    const { tr } = d.editor.state;
    d.editor.view.dispatch(tr.delete(d.at, d.at + 4).insertText("Echo", tr.mapping.map(1)));
    expectLost(d.now(), 9, "Echo");
  });

  it("a cleared row of cells: the comment over three of them is lost, one beside them stays", () => {
    const table = { type: "table", content: [{ type: "tableRow", content: [cell("aa"), cell("bb"), cell("cc")] }] };
    const s = open(docOf(para("Say Echo now."), table, para("end")), "bb");
    const other = open(docOf(para("Say Echo now."), table, para("end")), "Echo");
    for (const x of [s, other]) {
      const cellAt = (value: string) => find(x.editor.state.doc, value) - 2;
      x.editor.view.dispatch(x.editor.state.tr.setSelection(CellSelection.create(x.editor.state.doc, cellAt("aa"), cellAt("cc"))));
      x.editor.commands.deleteSelection();
    }
    expect(s.editor.state.doc.textContent).toBe("Say Echo now.end");
    expect(comment(s.now()).anchor).toMatchObject({ status: "detached", lost: true });
    expect(words(other.now())).toBe("Echo");
  });

  it("the editor's own undo brings the comment back to its words, redo loses it again with its spot", () => {
    const s = open(docOf(para("Say Echo now.")), "Echo");
    select(s.editor, s.at, s.at + 4);
    s.editor.commands.deleteSelection();
    s.editor.commands.undo();
    expect(s.editor.state.doc.textContent).toBe("Say Echo now.");
    expect(comment(s.now())).toMatchObject({ quote: "Echo", anchor: { status: "attached", from: s.at, to: s.at + 4 } });
    s.editor.commands.redo();
    expectLost(s.now(), s.at, "Echo");
  });

  // Tiptap's own keys and the table library do not join there: they take the paragraph out and put the same text in again.
  describe("a paragraph taken out and put back unchanged by the same change", () => {
    const quoted = (...words: string[]): JSONContent => ({ type: "blockquote", content: words.map(para) });
    const list = (...items: JSONContent[][]): JSONContent => ({ type: "bulletList", content: items.map((content) => ({ type: "listItem", content })) });
    const row = (...cells: string[]): JSONContent => ({ type: "table", content: [{ type: "tableRow", content: cells.map(cell) }] });
    /** The key as the editor's own handlers get it, the caret at `at`. */
    function press(editor: Editor, key: "Backspace" | "Delete", at: number) {
      select(editor, at);
      const event = { key, keyCode: key === "Delete" ? 46 : 8, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, preventDefault() {} };
      const view = { get state() { return editor.state; }, dispatch: (tr: Transaction) => editor.view.dispatch(tr), endOfTextblock: () => true, composing: false };
      expect(editor.state.plugins.some((plugin) => plugin.props.handleKeyDown?.call(plugin, view as never, event as never))).toBe(true);
    }
    function merge(editor: Editor, from: string, to: string) {
      const { doc } = editor.state;
      editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(doc, find(doc, from) - 2, find(doc, to) - 2)));
      expect(editor.commands.mergeCells()).toBe(true);
    }
    const joins: [string, JSONContent, "Backspace" | "Delete", string][] = [
      ["Backspace after a list", docOf(list([para("item")]), para("Say Echo now."), para("end")), "Backspace", "Say"],
      ["Backspace after a block quote", docOf(quoted("item"), para("Say Echo now."), para("end")), "Backspace", "Say"],
      ["Delete before a nested list", docOf(list([para("item"), list([para("Say Echo now."), list([para("deep")])], [para("two")])]), para("end")), "Delete", "item"],
    ];
    const join = (editor: Editor, key: "Backspace" | "Delete", where: string) => {
      editor.view.dispatch(closeHistory(editor.state.tr)); // the join is its own undo step, as it is after a pause
      press(editor, key, find(editor.state.doc, where) + (key === "Delete" ? where.length : 0));
    };

    it.each(joins)("%s: the comment stays on its words, also through undo and redo", (_name, content, key, where) => {
      const s = open(content, "Echo");
      join(s.editor, key, where);
      const { doc } = s.editor.state;
      if (key === "Backspace") expect(find(doc, "itemSay Echo now.")).toBeGreaterThan(0);
      else expect(doc.firstChild!.childCount).toBe(3); // the nested items stand beside "item" now
      expect(words(s.now())).toBe("Echo");
      s.editor.commands.undo();
      expect(s.editor.getJSON()).toEqual(s.editor.schema.nodeFromJSON(content).toJSON());
      expect(words(s.now())).toBe("Echo");
      s.editor.commands.redo();
      expect(words(s.now())).toBe("Echo");
    });

    it.each(joins)("%s: a comment that runs across the join keeps all its letters", (_name, content, key, where) => {
      const s = open(content, "Echo");
      const doc = s.editor.state.doc;
      const from = find(doc, "item") + 2;
      const to = find(doc, "Say") + 3;
      let now = start(content, from, to);
      s.editor.on("update", ({ transaction }) => {
        const next = { ...now.project, entries: [{ ...now.project.entries[0], content: s.editor.getJSON() }] };
        now = { state: s.editor.state, project: withCommentRevisions(now.project, next, { entryId: S, transaction }) };
      });
      expect(comment(now).quote).toBe("em\nSay");
      join(s.editor, key, where);
      expect(words(now)).toBe(key === "Backspace" ? "emSay" : "em\nSay");
    });

    it.each(joins)("%s: the spot of a lost comment and the memory of a shortened one go along, and come back with undo", (_name, content, key, where) => {
      const lost = open(content, "Echo");
      select(lost.editor, lost.at, lost.at + 4);
      lost.editor.commands.deleteSelection();
      join(lost.editor, key, where);
      expectLost(lost.now(), find(lost.editor.state.doc, "Say ") + 4, "Echo");
      lost.editor.commands.undo();
      expectLost(lost.now(), lost.at, "Echo");

      forgetProject(P);
      const short = open(content, "Echo");
      short.editor.view.dispatch(short.editor.state.tr.delete(short.at + 3, short.at + 4));
      expect(recall(P, S, "c")).toMatchObject({ quote: "Echo", at: short.at });
      join(short.editor, key, where);
      expect(words(short.now())).toBe("Ech");
      expect(recall(P, S, "c")).toMatchObject({ quote: "Echo", at: find(short.editor.state.doc, "Ech") });
      short.editor.commands.undo();
      expect(recall(P, S, "c")).toMatchObject({ quote: "Echo", at: short.at });
    });

    it("Merge cells: the comments of the cells that went into the first one stay, also through undo", () => {
      const s = open(docOf(row("aa", "bb", "Say Echo now."), para("end")), "Echo");
      merge(s.editor, "aa", "Say");
      expect(s.editor.state.doc.firstChild!.firstChild!.childCount).toBe(1);
      expect(words(s.now())).toBe("Echo");
      s.editor.commands.undo();
      expect(s.editor.state.doc.firstChild!.firstChild!.childCount).toBe(3);
      expect(words(s.now())).toBe("Echo");
    });

    // Without the editor's table repair, which adds a change of its own here that only the scrolling view hands on.
    it("Merge cells into an empty cell, with the row below it: the comment stays, also through undo and redo", () => {
      const content = docOf({ type: "table", content: ["", "Say Echo now."].map((words) => ({ type: "tableRow", content: [cell(words)] })) }, para("end"));
      const at = find(schema.nodeFromJSON(content), "Echo");
      let now = start(content, at, at + 4);
      now.state = EditorState.create({ doc: now.state.doc, plugins: [history()] });
      const run = (command: (state: EditorState, dispatch: (tr: Transaction) => void) => boolean) =>
        expect(command(now.state, (tr) => { now = change(now, () => tr); })).toBe(true);
      now.state = now.state.apply(now.state.tr.setSelection(CellSelection.create(now.state.doc, 2, 8)));
      for (const [command, place] of [[mergeCells, 8], [undo, at], [redo, 8]] as const) {
        run(command);
        expect(words(now)).toBe("Echo");
        expect(comment(now).anchor!.from).toBe(place);
      }
    });

    it("the same text put back twice stays lost: two merged cells with the same words, and a paragraph put in twice", () => {
      const s = open(docOf(row("aa", "Echo", "Echo", "bb"), para("end")), "Echo");
      merge(s.editor, "aa", "bb");
      const doc = s.editor.state.doc;
      expect(doc.textContent).toBe("aaEchoEchobbend");
      expect(comment(s.now()).anchor).toMatchObject({ status: "detached", lost: true });

      const twice = change(start(docOf(para("one"), para("Echo"), para("two")), 6, 10), (tr) => {
        const paragraph = tr.doc.child(1);
        return tr.delete(5, 11).insert(0, paragraph).insert(tr.doc.content.size, paragraph);
      });
      expect(twice.state.doc.textContent).toBe("EchoonetwoEcho");
      expect(comment(twice).anchor).toMatchObject({ status: "detached", lost: true });
    });

    it("two paragraphs with the same words, one put back: neither comment takes it", () => {
      for (const [from, to] of [[1, 5], [12, 16]]) {
        const now = change(start(docOf(para("Echo"), para("one"), para("Echo"), para("two")), from, to), (tr) => {
          const paragraph = tr.doc.child(2);
          return tr.delete(11, 17).delete(0, 6).insert(tr.doc.content.size, paragraph);
        });
        expect(now.state.doc.textContent).toBe("onetwoEcho");
        expect(comment(now).anchor).toMatchObject({ status: "detached", lost: true });
      }
    });

    it("changed on the way, by a mark or a letter, it stays lost", () => {
      for (const changed of [schema.text("Say Echo now.", [schema.marks.bold.create()]), schema.text("Say Echo now")]) {
        const now = change(start(docOf(para("Say Echo now."), para("one")), 5, 9), (tr) =>
          tr.delete(0, 15).insert(tr.doc.content.size, schema.nodes.paragraph.create(null, changed)));
        expect(now.state.doc.textContent).toContain("oneSay Echo now");
        expect(comment(now).anchor).toMatchObject({ status: "detached", lost: true });
      }
    });

    it("typed over with other words among them, the words it had do not take the new ones", () => {
      const now = change(start(docOf(para("one"), para("a"), para("two")), 6, 7), (tr) => tr.insertText("a", 3, 10));
      expect(now.state.doc.textContent).toBe("onawo");
      expect(comment(now).anchor).toMatchObject({ status: "detached", lost: true });
    });

    it("the same words typed or pasted over exactly one whole paragraph, or over the words of one, are new words", () => {
      const three = docOf(para("one"), para("a"), para("two"));
      for (const to of [7, 8, 9]) { // up to the end of the paragraph, past it, and into the next one
        const typed = change(start(three, 6, 7), (tr) => tr.insertText("a", 4, to));
        expect(typed.state.doc.textContent).toBe("oneatwo");
        expect(comment(typed).anchor, `typed to ${to}`).toMatchObject({ status: "detached", lost: true });
      }
      const pasted = change(start(docOf(para("oneatwo")), 4, 5), (tr) => tr.replace(4, 5, schema.nodeFromJSON(three).slice(4, 9)));
      expect(pasted.state.doc.childCount).toBe(3);
      expect(comment(pasted).anchor).toMatchObject({ status: "detached", lost: true });
    });

    it("a paragraph dragged elsewhere as a whole, dropped in the same change, takes its comment along", () => {
      const now = change(start(docOf(para("one"), para("Say Echo now."), para("two")), 10, 14), (tr) => {
        const paragraph = tr.doc.child(1);
        return tr.delete(5, 20).insert(tr.doc.content.size, paragraph);
      });
      expect(now.state.doc.textContent).toBe("onetwoSay Echo now.");
      expect(words(now)).toBe("Echo");
    });

    it("a line dragged from its start to the start of the next line takes its comment along, also through undo and redo", () => {
      const content = docOf(para("First"), para("Move Echo here"), para("Next"), para("Last stop"));
      const doc = schema.nodeFromJSON(content);
      const at = find(doc, "Echo");
      let now = start(content, at, at + 4);
      now.state = EditorState.create({ doc: now.state.doc, plugins: [history()] });
      const run = (tr: Transaction) => { now = change(now, () => tr); };
      // Select from start of line 2 (8) to start of line 3 (24), drop before "Last stop" (30).
      const sel = TextSelection.create(now.state.doc, 8, 24);
      const slice = sel.content();
      const target = dropPoint(now.state.doc, 30, slice) ?? 30;
      const tr = now.state.tr.setSelection(sel).deleteSelection();
      tr.replaceRange(tr.mapping.map(target), tr.mapping.map(target), slice);
      run(tr);
      expect(now.state.doc.textContent).toBe("FirstNextMove Echo hereLast stop");
      expect(words(now)).toBe("Echo");
      expect(comment(now).anchor!.from).toBe(find(now.state.doc, "Echo"));
      expect(undo(now.state, run)).toBe(true);
      expect(words(now)).toBe("Echo");
      expect(comment(now).anchor!.from).toBe(at);
      expect(redo(now.state, run)).toBe(true);
      expect(words(now)).toBe("Echo");
    });

    it("a paragraph taken once and put back twice, once by a step around other text, stays lost", () => {
      const P = (t: string) => schema.nodes.paragraph.create(null, schema.text(t));
      const content = docOf(para("one"), para("Echo"), para("end"));
      const now = start(content, 6, 10);
      const after = change(now, (tr) => {
        tr.delete(5, 11);
        tr.step(new ReplaceAroundStep(5, 10, 5, 10, new Slice(Fragment.from([P("Echo"), schema.nodes.blockquote.create()]), 0, 0), 7));
        return tr.insert(tr.doc.content.size, P("Echo"));
      });
      expect(after.state.doc.toString()).toBe('doc(paragraph("one"), paragraph("Echo"), blockquote(paragraph("end")), paragraph("Echo"))');
      expect(comment(after).anchor).toMatchObject({ status: "detached", lost: true });
    });

    it("cells pasted over cells, in a row or in a column: a comment does not follow the same words into another cell", () => {
      const rows = (cells: string[][]) => cells.map((row) => ({ type: "tableRow", content: row.map(cell) }));
      for (const [had, copied] of [[[["Echo", ""]], [["", "Echo"]]], [[["Echo"], [""]], [[""], ["Echo"]]]]) {
        const s = open(docOf({ type: "table", content: rows(had) }, para("end")), "Echo");
        const { doc } = s.editor.state;
        const cells: number[] = [];
        doc.descendants((node, pos) => { if (node.type.name === "tableCell") cells.push(pos); });
        s.editor.view.dispatch(s.editor.state.tr.setSelection(CellSelection.create(doc, cells[0], cells[1])));
        const view = { get state() { return s.editor.state; }, dispatch: (tr: Transaction) => s.editor.view.dispatch(tr) };
        const slice = new Slice(Fragment.from(rows(copied).map((row) => s.editor.schema.nodeFromJSON(row))), 0, 0);
        expect(handlePaste(view as never, new Event("paste") as never, slice)).toBe(true);
        expect(find(s.editor.state.doc, "Echo")).toBeGreaterThan(s.at);
        expect(comment(s.now()).anchor).toMatchObject({ status: "detached", lost: true });
      }
    });

    it("Delete row under a merged cell: the comment in that cell stays, one in another cell of the row is lost", () => {
      const tall = { type: "tableCell", attrs: { rowspan: 2 }, content: [para("Say Echo now.")] };
      const table = { type: "table", content: [{ type: "tableRow", content: [tall, cell("aa")] }, { type: "tableRow", content: [cell("bb")] }] };
      for (const [word, stays] of [["Echo", true], ["aa", false]] as const) {
        const s = open(docOf(table, para("end")), word);
        select(s.editor, find(s.editor.state.doc, "aa"));
        expect(s.editor.commands.deleteRow()).toBe(true);
        expect(s.editor.state.doc.textContent).toBe("Say Echo now.bbend");
        expect(words(s.now())).toBe(stays ? "Echo" : null);
      }
    });

    it("a comment whose words end up apart, with others between them, keeps those that did not move", () => {
      const table = { type: "table", content: [["aa", "bb"], ["cc", "dd"]].map((cells) => ({ type: "tableRow", content: cells.map(cell) })) };
      const content = docOf(table, para("end"));
      const s = open(content, "cc");
      const doc = s.editor.state.doc;
      let now = start(content, find(doc, "cc"), find(doc, "dd") + 2);
      s.editor.on("update", ({ transaction }) => {
        const next = { ...now.project, entries: [{ ...now.project.entries[0], content: s.editor.getJSON() }] };
        now = { state: s.editor.state, project: withCommentRevisions(now.project, next, { entryId: S, transaction }) };
      });
      merge(s.editor, "aa", "cc");
      expect(s.editor.state.doc.textContent).toBe("aaccbbddend");
      expect(words(now)).toBe("dd");
      expect(words(s.now())).toBe("cc");
    });
  });
});
