import { describe, expect, it } from "vitest";
import { getSchema, type JSONContent } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { EditorState, type Transaction } from "@tiptap/pm/state";
import type { Annotation, Entry, Project } from "../model";
import { createCommentAnchor, withCommentRevisions } from "../editor/commentAnchors";
import { documentExtensions } from "../editor/extensions";
import { repairTables } from "../editor/tables";
import { applyPatch, diffProject } from "../undo/patch";
import { commentsForExtraction, withAppended } from "./commentTransfer";

const schema = getSchema(documentExtensions());
const p = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });
const docOf = (...content: JSONContent[]) => schema.nodeFromJSON({ type: "doc", content });
const STAMP = "2026-12-22T12:00:00.000Z";

/** The first place of `words` in `doc`. */
function at(doc: ProseMirrorNode, words: string) {
  let from = -1;
  doc.descendants((node, pos) => {
    if (from < 0 && node.isText && node.text!.includes(words)) from = pos + node.text!.indexOf(words);
  });
  return { from, to: from + words.length };
}

function comment(doc: ProseMirrorNode, id: string, words: string, extra: Partial<Annotation> = {}): Annotation {
  const { from, to } = at(doc, words);
  return { id, entryId: "s", quote: words, text: id, resolved: false, createdAt: STAMP, kind: "comment",
    anchor: createCommentAnchor(doc, from, to, 4)!, ...extra };
}

const fragment = { id: "f" } as Entry;

/** Moves the words from the start of `first` to the end of `last`; `piece` is what the fragment holds. */
function move(doc: ProseMirrorNode, annotations: Annotation[], first: string, last = first, piece?: ProseMirrorNode) {
  const from = at(doc, first).from, to = at(doc, last).to;
  const held = piece ?? doc.cut(from, to);
  const result = commentsForExtraction(annotations, "s", doc, from, to, fragment, held);
  return { result, held, places: result.map((a) => a.entryId === "f"
    ? `${a.id}: ${held.textBetween(a.anchor!.from, a.anchor!.to, "\n")} in f@${a.anchor!.entryRevision}` : `${a.id}: ${a.entryId}`) };
}

describe("commentsForExtraction", () => {
  it("a selection starting in a list item takes its comment to the same words of the fragment", () => {
    const doc = docOf({ type: "bulletList", content: [
      { type: "listItem", content: [p("One Echo two.")] },
      { type: "listItem", content: [p("Three Echo.")] },
    ] }, p("After."));
    const { places } = move(doc, [comment(doc, "a", "Echo"), comment(doc, "b", "After")], "Echo two.", "Three Echo.");
    expect(places).toEqual(["a: Echo in f@0", "b: s"]);
  });

  it("a selection in a nested blockquote; a fragment that does not hold the words at the counted place keeps the comment", () => {
    const doc = docOf(p("Before."), { type: "blockquote", content: [{ type: "blockquote", content: [p("Deep Echo here.")] }] });
    const comments = [comment(doc, "a", "Echo")];
    const moved = move(doc, comments, "Deep", "here.");
    expect(moved.places).toEqual(["a: Echo in f@0"]);
    expect(moved.result[0].anchor).toMatchObject({ status: "attached", from: 8, to: 12, prefix: "Deep ", suffix: " here." });
    // One wrapper short: the count points two places off.
    expect(move(doc, comments, "Deep", "here.", docOf(p("Deep Echo here."))).places).toEqual(["a: s"]);
  });

  it("a comment straddling either edge, one without words, a lost, a detached and another section's stay", () => {
    const doc = docOf(p("Alpha beta gamma delta."));
    const lost = comment(doc, "lost", "beta");
    const comments = [
      comment(doc, "left", "Alpha be"),
      comment(doc, "right", "a delta"),
      comment(doc, "none", "beta", { quote: "", anchor: undefined }),
      { ...lost, id: "lost", anchor: { ...lost.anchor!, to: lost.anchor!.from, status: "detached" as const, lost: true as const } },
      comment(doc, "other", "beta", { entryId: "t" }),
      comment(doc, "inside", "gamma"),
    ];
    const { result, places } = move(doc, comments, "beta", "gamm");
    expect(places).toEqual(["left: s", "right: s", "none: s", "lost: s", "other: t", "inside: s"]);
    expect(result.every((a, i) => a === comments[i])).toBe(true);
    expect(move(doc, comments, "beta", "gamma").places[5]).toBe("inside: gamma in f@0");
  });

  it("an anchor that no longer holds its words does not take an equal word along", () => {
    const doc = docOf(p("Echo and Echo."));
    const stale = comment(doc, "a", "Echo");
    // Says the second "Echo", with the surroundings of the first: nothing on screen shows it there.
    stale.anchor = { ...stale.anchor!, from: 10, to: 14 };
    expect(move(doc, [stale], "and Echo").places).toEqual(["a: s"]);
  });

  it("through the project change: moved, shrunk and left alone, and no comment is detached", () => {
    const content = { type: "doc", content: [p("Say Echo now. Tail stays.")] };
    const doc = schema.nodeFromJSON(content);
    const entry: Entry = { id: "s", kind: "section", title: "One", content, contentRevision: 4, text: "", updatedAt: STAMP, origin: null };
    const comments = [comment(doc, "in", "Echo"), comment(doc, "over", "now. Tail"), comment(doc, "out", "stays")];
    const project: Project = { id: "p", title: "C14", createdAt: STAMP, updatedAt: STAMP, revision: 1, order: ["s"], entries: [entry], annotations: comments };
    const { from } = at(doc, "Say");
    const to = at(doc, "now. ").to;
    const piece = doc.cut(from, to);
    const added: Entry = { id: "f", kind: "fragment", title: "F", content: piece.toJSON(), text: "", updatedAt: STAMP, origin: null };
    const transaction = EditorState.create({ doc }).tr.delete(from, to);
    const next = withCommentRevisions(project, {
      ...project,
      entries: [{ ...entry, content: transaction.doc.toJSON() }, added],
      annotations: commentsForExtraction(comments, "s", doc, from, to, added, piece),
    }, { entryId: "s", transaction });
    expect(next.annotations!.map((a) => [a.id, a.entryId, a.quote, a.anchor!.status, a.anchor!.entryRevision])).toEqual([
      ["in", "f", "Echo", "attached", 0],
      ["over", "s", "Tail", "attached", 5],
      ["out", "s", "stays", "attached", 5],
    ]);
  });
});

describe("a comment shortened before the move", () => {
  it.each([1, 2, 3])("is whole again once the move and then the deletion are undone, after %i Undos of the move and the Redos between", (times) => {
    const content = { type: "doc", content: [p("Say Echo now. Tail.")] };
    const doc = schema.nodeFromJSON(content);
    const entry: Entry = { id: "s", kind: "section", title: "One", content, contentRevision: 4, text: "", updatedAt: STAMP, origin: null };
    const start: Project = { id: "short", title: "C14", createdAt: STAMP, updatedAt: STAMP, revision: 1, order: ["s"], entries: [entry], annotations: [comment(doc, "a", "Echo")] };
    const edit = (project: Project, transaction: Transaction, more: Partial<Project> = {}) => withCommentRevisions(project, {
      ...project, ...more, entries: [{ ...project.entries[0], content: transaction.doc.toJSON() }, ...(more.entries ?? project.entries.slice(1))],
    }, { entryId: "s", transaction });
    const pageOf = (project: Project) => EditorState.create({ doc: schema.nodeFromJSON(project.entries[0].content) });

    const shortened = edit(start, pageOf(start).tr.delete(7, 9));
    expect(shortened.annotations![0].quote).toBe("Ec");

    const page = pageOf(shortened).doc, from = 1, to = at(page, "now. ").to;
    const piece = page.cut(from, to);
    const added: Entry = { id: "f", kind: "fragment", title: "F", content: piece.toJSON(), text: "", updatedAt: STAMP, origin: null };
    const moved = edit(shortened, pageOf(shortened).tr.delete(from, to),
      { entries: [added], annotations: commentsForExtraction(shortened.annotations!, "s", page, from, to, added, piece) });
    const step = diffProject(shortened, moved);
    let undone = applyPatch(moved, step, "undo");
    for (let n = 1; n < times; n++) undone = applyPatch(applyPatch(undone, step, "redo"), step, "undo");
    expect(undone.annotations![0]).toMatchObject({ entryId: "s", quote: "Ec" });

    const typedBack = edit(undone, pageOf(undone).tr.insertText("ho", 7).setMeta("history$", { redo: false }));
    expect(typedBack.annotations![0]).toMatchObject({ quote: "Echo", anchor: { status: "attached", from: 5, to: 9 } });
  });
});

describe("withAppended", () => {
  const cell = (text: string) => ({ type: "tableCell", content: [p(text)] });
  const ragged = { type: "table", content: [
    { type: "tableRow", content: [cell("a"), cell("b")] },
    { type: "tableRow", content: [cell("c")] },
  ] };

  it("one mapping from before the change to the repaired document; what undo wrote on it stays", () => {
    const state = EditorState.create({ doc: docOf(p("Keep this."), { type: "paragraph" }) });
    const root = state.tr.replaceWith(state.doc.content.size - 2, state.doc.content.size, schema.nodeFromJSON(ragged));
    root.setMeta("history$", { redo: false });
    const after = state.apply(root);
    const repair = repairTables(after)!;
    const whole = withAppended(root, [repair], after.apply(repair).doc);
    expect(whole.before.eq(state.doc)).toBe(true);
    expect(whole.doc.eq(repair.doc)).toBe(true);
    expect(whole.getMeta("history$")).toEqual({ redo: false });
    expect(whole.time).toBe(root.time);
  });

  it("nothing added: the change itself", () => {
    const state = EditorState.create({ doc: docOf(p("Keep this.")) });
    const root = state.tr.insertText("x", 1);
    expect(withAppended(root, [state.apply(root).tr], root.doc)).toBe(root);
  });
});
