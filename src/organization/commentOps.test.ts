import { getSchema } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import { createCommentAnchor, withCommentRevisions } from "../editor/commentAnchors";
import { documentExtensions } from "../editor/extensions";
import { entry, newProject, validateProject, type Annotation, type Entry, type Project } from "../model";
import { applyPatch, canApply, diffProject, type Direction, type Patch } from "../undo/patch";
import { addComment, deleteComment, editComment, reattachComment, setResolved } from "./commentOps";

const schema = getSchema(documentExtensions());
// The second paragraph is longer than a comment's 48 letters of context: typing at its end is away from both places.
const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const WORDS = ["Echo gap Echo", "A long line that keeps a later letter well away from both of the places."];
const content = { type: "doc", content: WORDS.map(para) };
const section: Entry = { ...entry("section", "One"), content, text: WORDS.join("\n"), updatedAt: "2026-01-01T00:00:00.000Z" };
const docOf = (p: Project) => schema.nodeFromJSON(p.entries[0].content);
const place = (p: Project, from: number, to: number) => createCommentAnchor(docOf(p), from, to, p.entries[0].contentRevision ?? 0)!;
/** The first "Echo" is at 1 to 5, the second at 10 to 14. */
const FIRST = [1, 5] as const, SECOND = [10, 14] as const;

const base: Project = { ...newProject("Book"), entries: [section], order: [section.id] };
const one: Annotation = {
  id: "c1", entryId: section.id, quote: "Echo", text: "Note", resolved: false, createdAt: "2026-12-01T00:00:00.000Z",
  kind: "comment", anchor: place(base, ...FIRST),
};
const two: Annotation = { ...one, id: "c2", quote: "gap", text: "Other", anchor: place(base, 6, 9) };
const book: Project = { ...base, annotations: [one, two] };

/** What the app's `mutate` does with a change. */
const made = (p: Project, make: (p: Project) => Project): Project =>
  ({ ...withCommentRevisions(p, make(p)), revision: p.revision + 1, updatedAt: "2026-12-23T10:00:00.000Z" });
/** A later letter at the end of the section, as the editor hands it to `mutate`: the section's revision moves. */
function typed(p: Project, letter = "!"): Project {
  const state = EditorState.create({ doc: docOf(p) });
  const transaction = state.tr.insertText(letter, state.doc.content.size - 1);
  const next = { ...p, entries: p.entries.map((e) => ({ ...e, content: transaction.doc.toJSON(), text: transaction.doc.textContent })) };
  return { ...withCommentRevisions(p, next, { entryId: section.id, transaction }), revision: p.revision + 1 };
}
function take(p: Project, patch: Patch, dir: Direction): Project {
  expect(canApply(p, patch, dir)).toEqual({ ok: true });
  const next = applyPatch(p, patch, dir);
  validateProject(structuredClone(next));
  return next;
}
/** The comment c1 as typing inside its words leaves it. */
const setQuote = (p: Project, quote: string, from: number, to: number): Project =>
  ({ ...p, annotations: p.annotations!.map((a) => (a.id === "c1" ? { ...a, quote, anchor: place(p, from, to) } : a)) });
const find = (p: Project, id: string) => p.annotations?.find((a) => a.id === id);
const fields = (patch: Patch) => patch.changes.filter((c) => c.kind === "field").map((c) => c.path).sort();

describe("the five functions", () => {
  it("adds a comment at the end, a comment unless said otherwise", () => {
    const anchor = place(base, ...SECOND);
    const added = addComment(book, { id: "n", entryId: section.id, quote: "Echo", text: "New", anchor });
    expect(find(added, "n")).toEqual({ id: "n", entryId: section.id, quote: "Echo", text: "New", resolved: false, createdAt: expect.any(String), kind: "comment", anchor });
    expect(added.annotations!.slice(0, 2)).toEqual([one, two]);
    expect(added.annotations![0]).toBe(one);
    expect(added.entries).toBe(book.entries);
    const loose = addComment(base, { entryId: section.id, quote: "", text: "T", kind: "task" }).annotations![0];
    expect(loose.kind).toBe("task");
    expect(loose.id).toEqual(expect.any(String));
    expect(loose).not.toHaveProperty("anchor");
  });

  it("edits, ticks, deletes and attaches only the comment named", () => {
    const edited = editComment(book, "c1", "Changed");
    expect(find(edited, "c1")).toEqual({ ...one, text: "Changed" });
    const ticked = setResolved(book, "c1", true);
    expect(find(ticked, "c1")).toEqual({ ...one, resolved: true });
    expect(diffProject(book, ticked).changes).toEqual([{ kind: "field", path: "annotations/c1/resolved", before: false, after: true }]);
    const gone = deleteComment(book, "c1");
    expect(gone.annotations).toEqual([two]);
    expect(gone.annotations![0]).toBe(two);
    const moved = reattachComment(book, "c1", "elsewhere", "gap", place(base, 6, 9));
    expect(find(moved, "c1")).toEqual({ ...one, entryId: "elsewhere", quote: "gap", anchor: place(base, 6, 9) });
    for (const next of [edited, ticked, moved]) expect(next.annotations![1]).toBe(two);
    for (const next of [edited, ticked, gone, moved]) expect(next.entries).toBe(book.entries);
  });

  it("answers the same project for a comment that is not there", () => {
    for (const p of [book, base])
      for (const next of [
        editComment(p, "x", "t"), setResolved(p, "x", true), deleteComment(p, "x"),
        reattachComment(p, "x", section.id, "gap", place(base, 6, 9)),
      ])
        expect(next).toBe(p);
  });
});

describe("each is a step of undo that holds only what a person changed", () => {
  const steps: [string, (p: Project) => Project, string[]][] = [
    ["add", (p) => addComment(p, { id: "n", entryId: section.id, quote: "Echo", text: "New", anchor: place(p, ...SECOND) }), []],
    ["edit", (p) => editComment(p, "c1", "Changed"), ["annotations/c1/text"]],
    ["delete", (p) => deleteComment(p, "c1"), []],
    ["resolve", (p) => setResolved(p, "c1", true), ["annotations/c1/resolved"]],
    ["attach", (p) => reattachComment(p, "c1", section.id, "gap", place(p, 6, 9)), ["annotations/c1/anchor", "annotations/c1/quote"]],
  ];
  for (const [name, make, paths] of steps)
    it(`${name}: still applies, both ways, after typing moved the section's revision`, () => {
      const after = made(book, make);
      const patch = diffProject(book, after);
      expect(fields(patch)).toEqual(paths);
      const later = typed(after);
      expect(later.entries[0].contentRevision).toBe(1);
      const undone = take(later, patch, "undo");
      expect(undone.annotations?.map((a) => [a.id, a.text, a.resolved, a.quote])).toEqual(book.annotations!.map((a) => [a.id, a.text, a.resolved, a.quote]));
      for (const a of undone.annotations!) expect(a.anchor).toEqual({ ...find(book, a.id)!.anchor, entryRevision: 1 });
      const redone = take(undone, patch, "redo");
      expect(redone.annotations?.map((a) => [a.id, a.text, a.resolved, a.quote])).toEqual(after.annotations!.map((a) => [a.id, a.text, a.resolved, a.quote]));
    });

  it("from one of two identical quotes to the other: undo puts it back on the first, redo on the second", () => {
    const after = made(book, (p) => reattachComment(p, "c1", section.id, "Echo", place(p, ...SECOND)));
    const patch = diffProject(book, after);
    const where = (p: Project) => [find(p, "c1")!.anchor!.from, find(p, "c1")!.anchor!.to, find(p, "c1")!.anchor!.status];
    const later = typed(after);
    const undone = take(later, patch, "undo");
    expect(where(undone)).toEqual([...FIRST, "attached"]);
    expect(where(take(undone, patch, "redo"))).toEqual([...SECOND, "attached"]);
    expect(fields(patch)).toEqual(["annotations/c1/anchor"]);
  });

  it("an attach that can no longer be undone leaves an older one to undo under it: the comment is not put on other words", () => {
    const first = made(book, (p) => reattachComment(p, "c1", section.id, "Echo", place(p, ...SECOND)));
    const second = made(first, (p) => reattachComment(p, "c1", section.id, "gap", place(p, 6, 9)));
    // The writer has since shortened the attached words.
    const shorter = setQuote(second, "ga", 6, 8);
    expect(canApply(shorter, diffProject(first, second), "undo")).toEqual({ ok: false, why: "That item changed after this step." });
    const undone = take(shorter, diffProject(book, first), "undo");
    expect(find(undone, "c1")).toMatchObject({ quote: "ga", anchor: { from: FIRST[0], to: FIRST[0], status: "detached", lost: true } });
  });
});
