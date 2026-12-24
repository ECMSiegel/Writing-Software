import { describe, expect, it, vi } from "vitest";
import { getSchema, type JSONContent } from "@tiptap/core";
import { GapCursor } from "@tiptap/pm/gapcursor";
import type { Node as ProseMirrorNode, ResolvedPos } from "@tiptap/pm/model";
import { createCommentAnchor, resolveCommentAnchor } from "../editor/commentAnchors";
import { documentExtensions } from "../editor/extensions";
import { entry, newProject, validateProject, type Annotation, type Project } from "../model";
import { applyPatch, diffProject } from "../undo/patch";
import { mergeEntries, splitEntry } from "./splitMerge";

// SPLIT1: a split can cut inside a table or an inner list, and a half the save check refuses would stop the whole
// project from saving. Every place a caret (or a gap cursor) can stand is split here, and the halves merged again.
const schema = getSchema(documentExtensions());
const p = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });
const list = (type: string, ...content: JSONContent[]): JSONContent => ({ type, content });
const li = (...content: JSONContent[]): JSONContent => ({ type: "listItem", content });
const quote = (...content: JSONContent[]): JSONContent => ({ type: "blockquote", content });
const td = (words: string, attrs = {}, type = "tableCell"): JSONContent => ({ type, attrs, content: [p(words)] });
const tr = (...content: JSONContent[]): JSONContent => ({ type: "tableRow", content });
const picture = { type: "image", attrs: { assetId: "a".repeat(64), alt: "Picture" } };
const DOC = schema.nodeFromJSON({ type: "doc", content: [
  { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Head" }] },
  list("bulletList",
    li(p("Outer"), list("orderedList", li(p("In"), list("bulletList", li(p("Deep")))), li(p("Two")))),
    li(p("Next"), list("bulletList", li(p("Sub"))), quote(p("Qu")), p("More"))),
  quote(quote({ type: "paragraph", content: [{ type: "text", text: "No", marks: [{ type: "bold" }] },
    { type: "footnoteReference", attrs: { id: "n1" } }, { type: "text", text: "te" }] }), p("Out")),
  picture,
  { type: "table", content: [
    tr(td("h1", {}, "tableHeader"), td("h2", { colwidth: [120] }, "tableHeader"), td("h3", {}, "tableHeader")),
    tr(td("tall", { rowspan: 2 }), td("wide", { colspan: 2, colwidth: [120, 90] })),
    tr(td("c", { colwidth: [120] }), { type: "tableCell", content: [list("bulletList", li(p("Cl"), list("bulletList", li(p("In cell")))))] }),
  ] },
  picture,
  { type: "horizontalRule" },
  p("Tail"),
] });

// Cells merged across rows, across columns and both ways: one round of the table library's repair is not enough.
const MERGED = schema.nodeFromJSON({ type: "doc", content: [
  { type: "table", content: [
    tr(td("a"), td("b"), td("c", { rowspan: 2 })),
    tr(td("d", { colspan: 2 })),
    tr(td("block", { colspan: 2, rowspan: 2 }), td("f")),
    tr(td("g")),
    tr(td("h"), td("i", { colspan: 2, colwidth: [90, 90] })),
  ] },
  p("After"),
] });

/** Every character with its marks, every picture, rule and note mark, in reading order. */
const written = (...docs: ProseMirrorNode[]) => JSON.stringify(docs.flatMap((doc) => {
  const parts: unknown[] = [];
  doc.descendants((n) => {
    if (n.isText) for (const c of n.text!) parts.push(c, n.marks.map((m) => m.type.name));
    else if (n.isLeaf) parts.push(n.type.name, n.attrs);
  });
  return parts;
}));
const oneLine = (words: string) => words.replace(/\n/g, "");
const docOf = (project: Project, id: string) => schema.nodeFromJSON(project.entries.find((e) => e.id === id)!.content);
const saves = (project: Project) => {
  try { validateProject(structuredClone(project)); return true; } catch { return false; }
};
const holding = (doc: ProseMirrorNode) => ({ ...newProject("Half"), order: [], entries: [{ ...entry("fragment", "F"), content: structuredClone(doc.toJSON()) }] });

function project(DOC: ProseMirrorNode): Project {
  const made = newProject("Walk");
  Object.assign(made.entries[0], { content: DOC.toJSON(), contentRevision: 4 });
  const runs: [number, number][] = [];
  DOC.descendants((n, pos) => { if (n.isText) runs.push([pos, pos + n.nodeSize]); });
  made.annotations = [...runs, ...runs.slice(1).map(([, to], i): [number, number] => [runs[i][0], to])].map(([from, to], id): Annotation => ({
    id: String(id), entryId: made.entries[0].id, quote: DOC.textBetween(from, to, "\n"), text: "", resolved: false, createdAt: "", kind: "comment",
    anchor: createCommentAnchor(DOC, from, to, 4)!,
  }));
  return made;
}

/** Where the writer's caret can be: in text, or a gap beside a picture, table or rule. */
const caret = ($pos: ResolvedPos) => $pos.parent.inlineContent || (GapCursor as unknown as { valid($at: ResolvedPos): boolean }).valid($pos);

describe("a split at any place", () => {
  it.each([["lists, quotes, notes, pictures and a table", DOC], ["a table with cells merged both ways", MERGED]])(
    "leaves two sections that save, with every word once and each comment on its own; Undo and Merge too: %s", (_name, DOC) => {
    const start = project(DOC);
    const places = [...Array(DOC.content.size + 1).keys()].slice(1, -1);
    const id = start.entries[0].id;
    const wrong: string[] = [];
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const pos of places) {
      const must = caret(DOC.resolve(pos));
      const say = (why: string) => wrong.push(`${pos}${must ? "" : " (no caret)"} ${why}`);
      let split: Project;
      try { split = splitEntry(start, id, pos, "Second"); } catch (error) {
        if (must) say(`refused: ${(error as Error).message}`);
        continue;
      }
      const second = split.order[split.order.indexOf(id) + 1];
      const halves = [docOf(split, id), docOf(split, second)];
      if (!saves(split)) { say("stored unfit"); continue; }
      if (written(...halves) !== written(DOC)) say("other words");
      const cuts = [DOC.cut(0, pos), DOC.cut(pos, DOC.content.size)];
      cuts.forEach((cut, i) => { if (saves(holding(cut)) && !halves[i].eq(cut)) say("a valid half changed"); });
      for (const [i, a] of split.annotations!.entries()) {
        const before = start.annotations![i], { from, to } = before.anchor!;
        const side = to <= pos ? 0 : from >= pos ? 1 : null;
        if (side === null) { if (a.entryId !== id || a.anchor!.status !== "detached" || a.quote !== before.quote) say(`cut comment ${a.id}`); }
        else if (a.entryId !== [id, second][side] || !resolveCommentAnchor(a, halves[side]) || oneLine(a.quote) !== oneLine(before.quote)) say(`comment ${a.id} ${oneLine(before.quote)}`);
      }
      const undone = applyPatch(split, diffProject(start, split), "undo");
      if (!docOf(undone, id).eq(DOC) || undone.entries.length !== 1) say("Undo: other words");
      else if (undone.annotations!.some((a, i) => resolveCommentAnchor(a, DOC)?.from !== start.annotations![i].anchor!.from || a.quote !== start.annotations![i].quote)) say("Undo: a comment moved");
      const merged = mergeEntries(split, id, second);
      const whole = docOf(merged, id);
      if (!saves(merged)) say("merge: stored unfit");
      if (written(whole) !== written(...halves)) say("merge: other words");
      for (const [i, a] of merged.annotations!.entries())
        if (split.annotations![i].anchor!.status === "attached" && (!resolveCommentAnchor(a, whole) || a.quote !== split.annotations![i].quote)) say(`merge: comment ${a.id}`);
    }
    quiet.mockRestore();
    expect(wrong.slice(0, 12)).toEqual([]);
  }, 60_000);

  it("is not made at all when a half cannot be saved", () => {
    const start = project(DOC);
    start.entries[0].content = { type: "doc", content: [p("Words here."), { type: "image", attrs: { assetId: "a".repeat(64), alt: 5 } }] };
    start.annotations = [];
    const before = structuredClone(start);
    expect(() => splitEntry(start, start.entries[0].id, 4, "Second")).toThrow("The section cannot be split at this position.");
    expect(start).toEqual(before);
  });
});
