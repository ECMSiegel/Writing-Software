import { afterEach, describe, expect, it } from "vitest";
import { Editor, type JSONContent } from "@tiptap/react";
import { undo } from "@tiptap/pm/history";
import { documentExtensions } from "./extensions";
import { cutForFragment } from "../app/useFragmentActions";
import type { Annotation, Project } from "../model";
import { createCommentAnchor, withCommentRevisions } from "./commentAnchors";

// B4: the change Move to Fragments makes in the editor. A line it empties goes with it, in the same change.
const editors: Editor[] = [];
afterEach(() => { for (const e of editors.splice(0)) e.destroy(); });

function make(...content: JSONContent[]) {
  const editor = new Editor({ element: null, content: { type: "doc", content }, extensions: [...documentExtensions()] });
  // A headless editor runs no plugins: give it the ones a mounted editor has.
  editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
  editors.push(editor);
  return editor;
}
const p = (text?: string): JSONContent => ({ type: "paragraph", ...(text ? { content: [{ type: "text", text }] } : {}) });
const item = (text: string): JSONContent => ({ type: "listItem", content: [p(text)] });
const cell = (text: string): JSONContent => ({ type: "tableCell", content: [p(text)] });

/** The blocks as "type(children)" or "type:text". */
function shape(node: Editor["state"]["doc"]): string {
  if (node.isTextblock) return `${node.type.name}:${node.textContent}`;
  const children: string[] = [];
  node.forEach((child) => children.push(shape(child)));
  return `${node.type.name}(${children.join(", ")})`;
}
const drawn = (editor: Editor) => {
  const out: string[] = [];
  editor.state.doc.forEach((child) => out.push(shape(child)));
  return out;
};
/** From the start of the text `first` to the end of the text `last`. */
function span(editor: Editor, first: string, last = first): [number, number] {
  let from = -1, to = -1;
  editor.state.doc.descendants((node, pos) => {
    if (!node.isText) return;
    if (node.text === first) from = pos;
    if (node.text === last) to = pos + node.nodeSize;
  });
  return [from, to];
}
function cut(editor: Editor, first: string, last = first) {
  expect(cutForFragment(editor, ...span(editor, first, last))).toBeDefined();
}
const undoOnce = (editor: Editor) => undo(editor.state, (tr) => editor.view.dispatch(tr));

describe("Move to Fragments leaves no empty line behind", () => {
  it("a whole paragraph goes with its text", () => {
    const e = make(p("One."), p("Two."), p("Three."));
    cut(e, "Two.");
    expect(drawn(e)).toEqual(["paragraph:One.", "paragraph:Three."]);
  });

  it("the last paragraph and a heading go too", () => {
    const e = make({ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Title" }] }, p("One."), p("Two."));
    cut(e, "Two.");
    cut(e, "Title");
    expect(drawn(e)).toEqual(["paragraph:One."]);
  });

  it("two whole paragraphs leave no line", () => {
    const e = make(p("One."), p("Two."), p("Three."), p("Four."));
    cut(e, "Two.", "Three.");
    expect(drawn(e)).toEqual(["paragraph:One.", "paragraph:Four."]);
  });

  it("the only paragraph stays, empty", () => {
    const e = make(p("All of it."));
    cut(e, "All of it.");
    expect(drawn(e)).toEqual(["paragraph:"]);
  });

  it("part of a paragraph leaves the rest where it is", () => {
    const e = make(p("One."), p("Two words."), p("Three."));
    const [from] = span(e, "Two words.");
    cutForFragment(e, from, from + 3);
    expect(drawn(e)).toEqual(["paragraph:One.", "paragraph: words.", "paragraph:Three."]);
  });

  it("a list item goes whole, and the list with its only item", () => {
    const e = make(p("Before."), { type: "bulletList", content: [item("First."), item("Second.")] }, p("After."));
    cut(e, "First.");
    expect(drawn(e)).toEqual(["paragraph:Before.", "bulletList(listItem(paragraph:Second.))", "paragraph:After."]);
    cut(e, "Second.");
    expect(drawn(e)).toEqual(["paragraph:Before.", "paragraph:After."]);
  });

  it("a quote emptied with its paragraph goes", () => {
    const e = make(p("Before."), { type: "blockquote", content: [p("Quoted.")] });
    cut(e, "Quoted.");
    expect(drawn(e)).toEqual(["paragraph:Before."]);
  });

  it("a cut that runs into a table is answered with the table's repair in it: the comments beside it stay (C14)", () => {
    const row = (...texts: string[]) => ({ type: "tableRow", content: texts.map(cell) });
    const e = make(p("Before."), { type: "table", content: [row("a", "b"), row("c", "Kept.")] }, p("After."));
    const before = e.state.doc, [kept] = span(e, "Kept.");
    const change = cutForFragment(e, span(e, "Before.")[0] + 3, span(e, "a")[1])!;
    expect(change.before.eq(before)).toBe(true);
    expect(change.doc.eq(e.state.doc)).toBe(true);
    const comment = { id: "c", entryId: "s", quote: "Kept.", text: "", resolved: false, createdAt: "", kind: "comment", anchor: createCommentAnchor(before, kept, kept + 5, 0)! } as Annotation;
    const project = { id: "p", entries: [{ id: "s", content: before.toJSON() }], annotations: [comment] } as unknown as Project;
    const next = withCommentRevisions(project, { ...project, entries: [{ ...project.entries[0], content: e.getJSON() }] }, { entryId: "s", transaction: change });
    expect(next.annotations![0].anchor).toMatchObject({ status: "attached", from: span(e, "Kept.")[0] });
  });

  it("a table cell keeps its line", () => {
    const e = make(p("Before."), { type: "table", content: [{ type: "tableRow", content: [cell("Left."), cell("Right.")] }] }, p("After."));
    cut(e, "Left.");
    expect(drawn(e)).toEqual(["paragraph:Before.", "table(tableRow(tableCell(paragraph:), tableCell(paragraph:Right.)))", "paragraph:After."]);
  });

  it("one undo puts the text and its line back", () => {
    const e = make(p("One."), p("Two."), p("Three."));
    cut(e, "Two.");
    undoOnce(e);
    expect(drawn(e)).toEqual(["paragraph:One.", "paragraph:Two.", "paragraph:Three."]);
  });

  it("a letter typed just before is a step of its own", () => {
    const e = make(p("One."), p("Two"));
    const [, end] = span(e, "Two");
    e.view.dispatch(e.state.tr.insertText("x", end));
    cut(e, "Twox");
    undoOnce(e);
    expect(drawn(e)).toEqual(["paragraph:One.", "paragraph:Twox"]);
  });
});
