import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import type { Node as ProseNode } from "@tiptap/pm/model";
import { AllSelection, EditorState, NodeSelection, Selection, TextSelection } from "@tiptap/pm/state";
import { GapCursor } from "@tiptap/pm/gapcursor";
import { CellSelection } from "@tiptap/pm/tables";
import { documentExtensions } from "./extensions";
import { edgeMove } from "./sectionEdgeKeys";

// SC-12 step 2: headless states built from the app's own schema (as pageKeys.test.ts does).
const schema = getSchema(documentExtensions());
type Key = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";
const KEYS: Key[] = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];

const text = (t: string) => ({ type: "text", text: t });
const p = (...c: unknown[]) => ({ type: "paragraph", content: c.map((x) => (typeof x === "string" ? text(x) : x)) });
const h = (t: string) => ({ type: "heading", attrs: { level: 1 }, content: [text(t)] });
const li = (...c: unknown[]) => ({ type: "listItem", content: c });
const ul = (...items: unknown[]) => ({ type: "bulletList", content: items });
const ol = (...items: unknown[]) => ({ type: "orderedList", content: items });
const quote = (...c: unknown[]) => ({ type: "blockquote", content: c });
const code = (t: string) => ({ type: "codeBlock", content: [text(t)] });
const cell = (t: string) => ({ type: "tableCell", content: [p(t)] });
const row = (...cells: string[]) => ({ type: "tableRow", content: cells.map(cell) });
const table = (...rows: string[][]) => ({ type: "table", content: rows.map((r) => row(...r)) });
const image = { type: "image", attrs: { assetId: "a".repeat(64) } };
const rule = { type: "horizontalRule" };
const pageBreak = { type: "pageBreak" };
const note = { type: "footnoteReference", attrs: { id: "n1" } };

function docOf(...content: unknown[]): ProseNode {
  const doc = schema.nodeFromJSON({ type: "doc", content });
  doc.check();
  return doc;
}

/** Position of the first text node equal to `at`, plus `offset` (-1 offset means its end). */
function posOf(doc: ProseNode, at: string, offset: number): number {
  let found = -1;
  doc.descendants((n, pos) => {
    if (found < 0 && n.isText && n.text === at) found = pos + (offset < 0 ? at.length : offset);
  });
  if (found < 0) throw new Error(`no text "${at}"`);
  return found;
}

const caret = (doc: ProseNode, pos: number) => EditorState.create({ doc, selection: TextSelection.create(doc, pos) });
const startOf = (doc: ProseNode, at: string) => caret(doc, posOf(doc, at, 0));
const endOf = (doc: ProseNode, at: string) => caret(doc, posOf(doc, at, -1));

/** Every key's answer from one state, with `atVisualEdge` given for Up and Down. */
function answers(state: EditorState, atVisualEdge = true, shift = false) {
  return Object.fromEntries(KEYS.map((k) => [k, edgeMove(state, k, shift, atVisualEdge)]));
}
const atStart = { ArrowUp: "previous", ArrowDown: null, ArrowLeft: "previous", ArrowRight: null };
const atEnd = { ArrowUp: null, ArrowDown: "next", ArrowLeft: null, ArrowRight: "next" };
const nowhere = { ArrowUp: null, ArrowDown: null, ArrowLeft: null, ArrowRight: null };

describe("SC-12 step 2: edgeMove at a section's start and end", () => {
  it("paragraphs: the first block's start goes to the previous section, the last block's end to the next", () => {
    const doc = docOf(p("One two"), p("Three"));
    expect(answers(startOf(doc, "One two"))).toEqual(atStart);
    expect(answers(endOf(doc, "Three"))).toEqual(atEnd);
  });

  it("Up and Down need atVisualEdge (the caret's line is the block's first or last)", () => {
    const doc = docOf(p("One two"), p("Three"));
    expect(edgeMove(startOf(doc, "One two"), "ArrowUp", false, false)).toBeNull();
    expect(edgeMove(endOf(doc, "Three"), "ArrowDown", false, false)).toBeNull();
    // Left and Right do not read it: the caret's position decides.
    expect(edgeMove(startOf(doc, "One two"), "ArrowLeft", false, false)).toBe("previous");
    expect(edgeMove(endOf(doc, "Three"), "ArrowRight", false, false)).toBe("next");
  });

  it("a block in the middle never leaves the section, even on its edge line", () => {
    const doc = docOf(p("One"), p("Two"), p("Three"));
    expect(answers(startOf(doc, "Two"))).toEqual(nowhere);
    expect(answers(endOf(doc, "Two"))).toEqual(nowhere);
    // Down on the first block's last line, Up on the last block's first line: inside the section.
    expect(edgeMove(endOf(doc, "One"), "ArrowDown", false, true)).toBeNull();
    expect(edgeMove(startOf(doc, "Three"), "ArrowUp", false, true)).toBeNull();
  });

  it("Up on the last block and Down on the first block stay inside (two blocks)", () => {
    const doc = docOf(p("First"), p("Last"));
    expect(edgeMove(startOf(doc, "Last"), "ArrowUp", false, true)).toBeNull();
    expect(edgeMove(endOf(doc, "First"), "ArrowDown", false, true)).toBeNull();
  });

  it("a caret inside the text, not at its start or end, moves nowhere by Left or Right", () => {
    const doc = docOf(p("Only"));
    const mid = caret(doc, posOf(doc, "Only", 2));
    expect(edgeMove(mid, "ArrowLeft", false, true)).toBeNull();
    expect(edgeMove(mid, "ArrowRight", false, true)).toBeNull();
    // A one-line paragraph: Up and Down leave from anywhere on its line.
    expect(edgeMove(mid, "ArrowUp", false, true)).toBe("previous");
    expect(edgeMove(mid, "ArrowDown", false, true)).toBe("next");
  });

  it("an empty section: every key leaves it, Up and Down only with atVisualEdge", () => {
    const doc = docOf(p());
    const state = caret(doc, 1);
    expect(answers(state)).toEqual({ ArrowUp: "previous", ArrowDown: "next", ArrowLeft: "previous", ArrowRight: "next" });
    expect(answers(state, false)).toEqual({ ArrowUp: null, ArrowDown: null, ArrowLeft: "previous", ArrowRight: "next" });
  });

  it("headings at the start and end", () => {
    const doc = docOf(h("Title"), p("Body"), h("Closing"));
    expect(answers(startOf(doc, "Title"))).toEqual(atStart);
    expect(answers(endOf(doc, "Closing"))).toEqual(atEnd);
  });

  it("lists: only the first item's start and the last item's end are edges, nested ones included", () => {
    const first = docOf(ul(li(p("a")), li(p("b"))), p("after"));
    expect(answers(startOf(first, "a"))).toEqual(atStart);
    expect(answers(startOf(first, "b"))).toEqual(nowhere);
    const last = docOf(p("before"), ol(li(p("a")), li(p("b"), ul(li(p("deep"))))));
    expect(answers(endOf(last, "deep"))).toEqual(atEnd);
    expect(answers(endOf(last, "b"))).toEqual(nowhere);
    expect(answers(endOf(last, "a"))).toEqual(nowhere);
  });

  it("a quote and a code block at the edges", () => {
    const doc = docOf(quote(p("Quoted")), p("Middle"), code("x = 1"));
    expect(answers(startOf(doc, "Quoted"))).toEqual(atStart);
    expect(answers(endOf(doc, "x = 1"))).toEqual(atEnd);
  });

  it("tables: the first cell's start and the last cell's end are edges; other first-row and last-row cells are not", () => {
    const leading = docOf(table(["a", "b"], ["c", "d"]), p("after"));
    expect(answers(startOf(leading, "a"))).toEqual(atStart);
    // Open point (notes): the top-right cell's first line is the section's first visual line, but
    // a cell sits before it, so Up stays with the table keys (today: a gap cursor above the table).
    expect(answers(startOf(leading, "b"))).toEqual(nowhere);
    expect(answers(endOf(leading, "d"))).toEqual(nowhere);
    const trailing = docOf(p("before"), table(["a", "b"], ["c", "d"]));
    expect(answers(endOf(trailing, "d"))).toEqual(atEnd);
    expect(answers(endOf(trailing, "c"))).toEqual(nowhere);
  });

  it("a table at the end as the mode leaves it (SC-22's trailing paragraph): the empty last paragraph is the edge", () => {
    const doc = docOf(p("before"), table(["a", "b"], ["c", "d"]), p());
    expect(answers(endOf(doc, "d"))).toEqual(nowhere);
    expect(answers(caret(doc, doc.content.size - 1))).toEqual({ ArrowUp: null, ArrowDown: "next", ArrowLeft: null, ArrowRight: "next" });
  });

  it("a picture, rule or page break at the start: the text after it is not the edge; a gap cursor before it is", () => {
    for (const atom of [image, rule, pageBreak]) {
      const doc = docOf(atom, p("Text"));
      // Its text is still the section's last block, so only the start side is held back.
      expect(answers(startOf(doc, "Text"))).toEqual({ ArrowUp: null, ArrowDown: "next", ArrowLeft: null, ArrowRight: null });
      expect(answers(EditorState.create({ doc, selection: NodeSelection.create(doc, 0) }))).toEqual(nowhere);
      const gap = EditorState.create({ doc, selection: new GapCursor(doc.resolve(0)) });
      expect(gap.selection.empty).toBe(true);
      expect(answers(gap)).toEqual(atStart);
    }
  });

  it("a picture, rule or page break at the end: the text before it is not the edge; a gap cursor after it is", () => {
    for (const atom of [image, rule, pageBreak]) {
      const doc = docOf(p("Text"), atom);
      // Its text is still the section's first block, so only the end side is held back.
      expect(answers(endOf(doc, "Text"))).toEqual({ ArrowUp: "previous", ArrowDown: null, ArrowLeft: null, ArrowRight: null });
      const atomPos = doc.child(0).nodeSize;
      expect(answers(EditorState.create({ doc, selection: NodeSelection.create(doc, atomPos) }))).toEqual(nowhere);
      const gap = EditorState.create({ doc, selection: new GapCursor(doc.resolve(doc.content.size)) });
      expect(answers(gap)).toEqual(atEnd);
    }
  });

  it("a gap cursor between two blocks in the middle is no edge", () => {
    const doc = docOf(p("One"), image, p("Two"));
    const gap = EditorState.create({ doc, selection: new GapCursor(doc.resolve(doc.child(0).nodeSize)) });
    expect(answers(gap)).toEqual(nowhere);
  });

  it("a footnote marker: the edge is past it, not before it", () => {
    const end = docOf(p("Text", note));
    const before = caret(end, posOf(end, "Text", -1));
    const after = caret(end, end.content.size - 1);
    expect(edgeMove(before, "ArrowRight", false, true)).toBeNull();
    expect(edgeMove(after, "ArrowRight", false, true)).toBe("next");
    expect(edgeMove(after, "ArrowDown", false, true)).toBe("next");
    const start = docOf(p(note, "Text"));
    expect(edgeMove(caret(start, 1), "ArrowLeft", false, true)).toBe("previous");
    expect(edgeMove(caret(start, 2), "ArrowLeft", false, true)).toBeNull();
    // A selected marker is a non-empty selection.
    expect(answers(EditorState.create({ doc: start, selection: NodeSelection.create(start, 1) }))).toEqual(nowhere);
  });

  it("a hard break at the very end: the caret after it is the end", () => {
    const doc = docOf(p("Line", { type: "hardBreak" }));
    expect(edgeMove(caret(doc, doc.content.size - 1), "ArrowRight", false, true)).toBe("next");
    expect(edgeMove(endOf(doc, "Line"), "ArrowRight", false, true)).toBeNull();
  });
});

describe("SC-12 step 2: Shift and non-empty selections never leave (master default SCD-7)", () => {
  const doc = docOf(p("One two"), p("Three four"));

  it("Shift at either edge gives null for every key", () => {
    expect(answers(startOf(doc, "One two"), true, true)).toEqual(nowhere);
    expect(answers(endOf(doc, "Three four"), true, true)).toEqual(nowhere);
  });

  it("a text selection reaching the edge gives null for every key", () => {
    const end = doc.content.size - 1;
    const toEnd = EditorState.create({ doc, selection: TextSelection.create(doc, end - 4, end) });
    const fromStart = EditorState.create({ doc, selection: TextSelection.create(doc, 1, 4) });
    const backwards = EditorState.create({ doc, selection: TextSelection.create(doc, end, end - 4) });
    for (const state of [toEnd, fromStart, backwards]) expect(answers(state)).toEqual(nowhere);
  });

  it("select-all and a cell selection give null", () => {
    expect(answers(EditorState.create({ doc, selection: new AllSelection(doc) }))).toEqual(nowhere);
    const t = docOf(table(["a", "b"], ["c", "d"]));
    const cells: number[] = [];
    t.descendants((n, pos) => {
      if (n.type.name === "tableCell") cells.push(pos);
    });
    const sel = CellSelection.create(t, cells[0], cells[cells.length - 1]);
    expect(answers(EditorState.create({ doc: t, selection: sel }))).toEqual(nowhere);
  });

  it("an empty section's select-all is still a selection (null)", () => {
    const empty = docOf(p());
    const all = EditorState.create({ doc: empty, selection: new AllSelection(empty) });
    expect(all.selection.empty).toBe(false);
    expect(answers(all)).toEqual(nowhere);
  });
});

describe("SC-12 step 2: right-to-left paragraphs (open point in notes/SC-PURE.md)", () => {
  it("reads Left as backward and Right as forward in the document, whatever the paragraph's direction", () => {
    // Direction is a display decoration (paragraphDirection.ts), not in the state, so edgeMove cannot see it.
    const doc = docOf(p("שלום עולם"));
    const end = endOf(doc, "שלום עולם");
    const start = startOf(doc, "שלום עולם");
    expect(edgeMove(end, "ArrowRight", false, true)).toBe("next");
    expect(edgeMove(end, "ArrowLeft", false, true)).toBeNull();
    expect(edgeMove(start, "ArrowLeft", false, true)).toBe("previous");
    expect(edgeMove(start, "ArrowRight", false, true)).toBeNull();
  });
});

describe("SC-12 step 2: the fixtures are what they claim", () => {
  it("Selection.atStart and atEnd of a plain section match the edges edgeMove reports", () => {
    const doc = docOf(p("One"), p("Two"));
    expect(answers(EditorState.create({ doc, selection: Selection.atStart(doc) }))).toEqual(atStart);
    expect(answers(EditorState.create({ doc, selection: Selection.atEnd(doc) }))).toEqual(atEnd);
  });
});
