import { describe, expect, it, vi } from "vitest";
import { getSchema, type JSONContent } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { createCommentAnchor, resolveCommentAnchor } from "../editor/commentAnchors";
import { NodeSelection } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import { documentExtensions } from "../editor/extensions";
import { entry, newProject, validateProject, type Annotation } from "../model";
import { commentsForExtraction } from "./commentTransfer";
import { savablePiece } from "./savablePiece";

// C14: a cut can leave what the save check refuses (an item without its first line, uneven rows), and from then on
// nothing in the project would save. Every piece Move to Fragments can cut is walked here.
const p = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });

describe("the piece a fragment is made of", () => {
  const schema = getSchema(documentExtensions());
  const list = (type: string, ...content: JSONContent[]): JSONContent => ({ type, content });
  const li = (...content: JSONContent[]): JSONContent => ({ type: "listItem", content });
  const quote = (...content: JSONContent[]): JSONContent => ({ type: "blockquote", content });
  const td = (words: string, attrs = {}, type = "tableCell"): JSONContent => ({ type, attrs, content: [p(words)] });
  const tr = (...content: JSONContent[]): JSONContent => ({ type: "tableRow", content });
  const DOC = schema.nodeFromJSON({ type: "doc", content: [
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Head" }] },
    list("bulletList",
      li(p("Outer"), list("orderedList", li(p("In"), list("bulletList", li(p("Deep")))), li(p("Two")))),
      li(p("Next"), list("bulletList", li(p("Sub"))), quote(p("Qu")), p("More"))),
    quote(quote({ type: "paragraph", content: [{ type: "text", text: "No", marks: [{ type: "bold" }] },
      { type: "footnoteReference", attrs: { id: "n1" } }, { type: "text", text: "te" }] }), p("Out")),
    { type: "image", attrs: { assetId: "a".repeat(64), alt: "Picture" } },
    { type: "table", content: [
      tr(td("h1", {}, "tableHeader"), td("h2", {}, "tableHeader"), td("h3", {}, "tableHeader")),
      tr(td("tall", { rowspan: 2 }), td("wide", { colspan: 2 })),
      tr(td("c"), { type: "tableCell", content: [list("bulletList", li(p("Cl"), list("bulletList", li(p("In cell")))))] }),
    ] },
    p("Tail"),
  ] });

  const saved = (doc: ProseMirrorNode) => {
    const piece = { ...entry("fragment", "F"), content: doc.toJSON() };
    try { validateProject({ ...newProject("Walk"), entries: [piece], order: [] }); return true; } catch { return false; }
  };
  /** Every word with its marks, every picture and note mark, in reading order. */
  const written = (doc: ProseMirrorNode) => {
    const parts: unknown[] = [];
    doc.descendants((n) => { if (n.isText) parts.push(n.text, n.marks.map((m) => m.type.name)); else if (n.isLeaf) parts.push(n.type.name, n.attrs); });
    return JSON.stringify(parts);
  };
  const runs: [number, number][] = [];
  DOC.descendants((n, pos) => { if (n.isText) runs.push([pos, pos + n.nodeSize]); });
  // One comment on each run of words, and one from each run into the next: across the lines, items and cells between.
  const comments = [...runs, ...runs.slice(1).map(([, to], i): [number, number] => [runs[i][0], to])].map(([from, to], id): Annotation => ({
    id: String(id), entryId: "s", quote: DOC.textBetween(from, to, "\n"), text: "", resolved: false, createdAt: "", kind: "comment",
    anchor: createCommentAnchor(DOC, from, to, 0)!,
  }));
  const oneLine = (quote: string) => quote.replace(/\n/g, "");

  it("every selection: stored as it saves, with the same words in the same order and each comment on its own", () => {
    // A selection starts and ends in text, or is a whole table cell, a selected node or everything; every other pair
    // of places is walked too.
    const places = [...Array(DOC.content.size + 1).keys()];
    const inText = (at: number) => DOC.resolve(at).parent.inlineContent;
    const cells: number[] = [];
    DOC.descendants((n, pos) => { if (/^table(Cell|Header)$/.test(n.type.name)) cells.push(pos); });
    const whole = new Set([`0-${DOC.content.size}`, ...cells.flatMap((a) => cells.map((b) => {
      const { from, to } = CellSelection.create(DOC, a, b);
      return `${from}-${to}`;
    }))]);
    DOC.descendants((n, pos) => { if (NodeSelection.isSelectable(n)) whole.add(`${pos}-${pos + n.nodeSize}`); });
    const wrong: string[] = [];
    const refusals = vi.spyOn(console, "error").mockImplementation(() => {});
    let mended = 0, pieces = 0;
    for (const from of places) for (const to of places) {
      if (to <= from) continue;
      pieces++;
      const cut = DOC.cut(from, to), fit = savablePiece(cut);
      const say = (why: string) => wrong.push(`${from}-${to} ${why}: ${fit?.doc ?? cut}`);
      // What no selection can be may be refused, but never stored unfit.
      if (!fit) { if ((inText(from) && inText(to)) || whole.has(`${from}-${to}`)) say("no piece"); continue; }
      if (saved(cut)) { if (fit.doc !== cut) say("a valid piece changed"); }
      else mended++;
      if (!saved(fit.doc)) say("refused");
      if (written(fit.doc) !== written(cut)) say("other words");
      const moved = commentsForExtraction(comments, "s", DOC, from, to, { ...entry("fragment", "F"), id: "f" }, fit.doc, fit.mapping);
      for (const [i, a] of comments.entries()) {
        const inside = a.anchor!.from >= from && a.anchor!.to <= to;
        const now = moved[i];
        if (inside !== (now.entryId === "f")) say(`comment ${a.quote} ${inside ? "left behind" : "taken"}`);
        else if (inside && (!resolveCommentAnchor(now, fit.doc) || oneLine(now.quote) !== oneLine(a.quote))) say(`comment ${a.quote} on other words`);
      }
    }
    refusals.mockRestore();
    expect(wrong.slice(0, 8)).toEqual([]);
    expect(mended).toBeGreaterThan(pieces / 10);
  }, 60_000);

  it("merged cells: a cut that leaves more than one round of repair is still a piece", () => {
    const doc = schema.nodeFromJSON({ type: "doc", content: [{ type: "table", content: [
      tr(td("a"), td("b"), td("c", { rowspan: 2 })),
      tr(td("d", { colspan: 2 })),
    ] }] });
    const at: Record<string, number> = {};
    doc.descendants((n, pos) => { if (n.isText) at[n.text!] = pos; });
    const cut = doc.cut(at.b, at.d + 1), fit = savablePiece(cut);
    expect(fit && saved(fit.doc)).toBe(true);
    expect(written(fit!.doc)).toBe(written(cut));
  });

  it("a piece that cannot be made valid is no piece", () => {
    const image = schema.nodes.image.create({ assetId: "a".repeat(64), alt: 5 });
    expect(savablePiece(schema.nodes.doc.create(null, [image]))).toBeNull();
  });
});
