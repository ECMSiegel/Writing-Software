import { afterEach, describe, expect, it } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { AllSelection, NodeSelection, TextSelection, type Selection } from "@tiptap/pm/state";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { CellSelection } from "@tiptap/pm/tables";
import { documentExtensions } from "../editor/extensions";
import { posOf } from "../test/posOf";
import { insertFootnoteMarker } from "./citationInsert";

let editor: Editor | undefined;
afterEach(() => editor?.destroy());

const p = (...content: (string | JSONContent)[]): JSONContent =>
  ({ type: "paragraph", content: content.map((c) => typeof c === "string" ? { type: "text", text: c } : c) });
const cell = (text: string) => ({ type: "tableCell", content: [text ? p(text) : p()] });
const picture = { type: "image", attrs: { assetId: "a".repeat(64), alt: "" } };

/** The writing as one line: "|" between blocks, "[id]" for a note's mark, "{picture}" for a picture. */
function shown(doc: ProseMirrorNode): string {
  const blocks: string[] = [];
  doc.descendants((node) => {
    if (node.type.name === "image") blocks.push("{picture}");
    if (!node.isTextblock) return true;
    let line = "";
    node.forEach((child) => { line += child.isText ? child.text : `[${child.attrs.id}]`; });
    blocks.push(line);
    return false;
  });
  return blocks.join("|");
}
/** The place just before (`side` 0) or after (1) the first `words`. */
const place = (doc: ProseMirrorNode, words: string, side: 0 | 1) => posOf(doc, words) + side * words.length;
function cite(content: JSONContent[], select: (doc: ProseMirrorNode) => Selection, inline = false) {
  editor?.destroy();
  editor = new Editor({ element: null, content: { type: "doc", content }, extensions: documentExtensions() });
  editor.view.dispatch(editor.state.tr.setSelection(select(editor.state.doc)));
  let steps = 0;
  editor.on("transaction", ({ transaction }) => { if (transaction.docChanged) steps++; });
  expect(insertFootnoteMarker(editor, "n", inline)).toBe(true);
  // One change of the page is one step of Undo.
  expect(steps).toBe(1);
  return editor;
}
const words = (from: string, to = from) => (doc: ProseMirrorNode) => TextSelection.create(doc, place(doc, from, 0), place(doc, to, 1));
const backwards = (text: string) => (doc: ProseMirrorNode) => TextSelection.create(doc, place(doc, text, 1), place(doc, text, 0));
const sentence = [p("He wrote that all men are free, and left.")];
/** Types a letter where the cursor was left. */
const typed = (e: Editor) => { e.view.dispatch(e.state.tr.insertText("X")); return shown(e.state.doc); };

describe("a note put in while words are selected keeps the words", () => {
  it("puts the mark right after them and leaves the cursor after the mark", () => {
    const e = cite(sentence, words("all men are free"));
    expect(shown(e.state.doc)).toBe("He wrote that all men are free[n], and left.");
    expect(e.state.selection.empty).toBe(true);
    expect(typed(e)).toBe("He wrote that all men are free[n]X, and left.");
  });
  it("does the same for a selection made backwards", () => {
    expect(shown(cite(sentence, backwards("all men are free")).state.doc)).toBe("He wrote that all men are free[n], and left.");
  });
  it("stands before the full stop that was not selected, after the one that was", () => {
    expect(shown(cite(sentence, words("left")).state.doc)).toBe("He wrote that all men are free, and left[n].");
    expect(shown(cite(sentence, words("left.")).state.doc)).toBe("He wrote that all men are free, and left.[n]");
  });
  it("goes to the end of a selection over several paragraphs, a heading too", () => {
    const three = [p("One two."), { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Three" }] }, p("Four five.")];
    expect(shown(cite(three, words("two.", "Four")).state.doc)).toBe("One two.|Three|Four[n] five.");
    expect(shown(cite(three, words("Three")).state.doc)).toBe("One two.|Three[n]|Four five.");
  });
  it("stays with the last selected words when the selection runs on to the start of the next paragraph, or over empty ones", () => {
    const next = [p("One two."), p(), p("Three.")];
    expect(shown(cite(next, (doc) => TextSelection.create(doc, 1, place(doc, "Three.", 0))).state.doc)).toBe("One two.[n]||Three.");
  });
  it("keeps everything when the whole section is selected", () => {
    expect(shown(cite([p("One."), p("Two.")], (doc) => new AllSelection(doc)).state.doc)).toBe("One.|Two.[n]");
    expect(shown(cite([p("One."), picture], (doc) => new AllSelection(doc)).state.doc)).toBe("One.[n]|{picture}");
  });
  it("keeps a selected picture and puts the mark in a line of its own after it", () => {
    const e = cite([p("One."), picture, p("Two.")], (doc) => NodeSelection.create(doc, 6));
    expect(shown(e.state.doc)).toBe("One.|{picture}|[n]|Two.");
    expect(typed(e)).toBe("One.|{picture}|[n]X|Two.");
  });
  it("keeps a selected note mark and goes after it", () => {
    const e = cite([p("One", { type: "footnoteReference", attrs: { id: "old" } }, " two.")], (doc) => NodeSelection.create(doc, 4));
    expect(shown(e.state.doc)).toBe("One[old][n] two.");
  });
  it("keeps every selected cell, whichever way they were selected", () => {
    const row = (...texts: string[]) => ({ type: "tableRow", content: texts.map(cell) });
    const table = [{ type: "table", content: [row("a", "b"), row("c", "d")] }, p("After.")];
    const cellAt = (doc: ProseMirrorNode, text: string) => place(doc, text, 0) - 2;
    expect(shown(cite(table, (doc) => CellSelection.create(doc, cellAt(doc, "a"), cellAt(doc, "d"))).state.doc)).toBe("a|b|c|d[n]|After.");
    expect(shown(cite(table, (doc) => CellSelection.create(doc, cellAt(doc, "d"), cellAt(doc, "a"))).state.doc)).toBe("a|b|c|d[n]|After.");
    expect(shown(cite(table, words("b")).state.doc)).toBe("a|b[n]|c|d|After.");
  });
  it("puts the mark in an empty cell without adding a line to it", () => {
    const table = [{ type: "table", content: [{ type: "tableRow", content: [cell(""), cell("")] }] }];
    const e = cite(table, (doc) => CellSelection.create(doc, 2, 6));
    expect(shown(e.state.doc)).toBe("|[n]");
  });
  it("puts an APA citation before the full stop that ends the selection, as it does at the cursor", () => {
    const e = cite(sentence, words("and left."), true);
    expect(shown(e.state.doc)).toBe("He wrote that all men are free, and left [n].");
    expect(typed(e)).toBe("He wrote that all men are free, and left [n].X");
    expect(shown(cite(sentence, words("all men are free"), true).state.doc)).toBe("He wrote that all men are free[n], and left.");
  });
  it("leaves an abbreviation its full stop and puts an APA citation after it, one space on", () => {
    const e = cite([p("Smith et al.")], words("et al."), true);
    expect(typed(e)).toBe("Smith et al. [n]X");
    const italic = { type: "text", marks: [{ type: "italic" }], text: "et al" };
    expect(typed(cite([p("Smith ", italic, ".")], (doc) => TextSelection.create(doc, doc.content.size - 1), true))).toBe("Smith et al. [n]X");
    expect(typed(cite([p("Smith ", { ...italic, text: "left" }, ".")], (doc) => TextSelection.create(doc, doc.content.size - 1), true))).toBe("Smith left [n].X");
  });
  it("puts an APA citation after the full stop in a block quote", () => {
    const e = cite([{ type: "blockquote", content: [p("Quoted words.")] }], words("Quoted words."), true);
    expect(typed(e)).toBe("Quoted words. [n]X");
  });
  it("takes no mark out of a code block for an APA citation, and leaves the cursor where the note mark does", () => {
    const code = [{ type: "codeBlock", content: [{ type: "text", text: "return x;" }] }];
    const note = typed(cite(code, words("return x;")));
    expect(note).toBe("return x;|[n]X");
    expect(typed(cite(code, words("return x;"), true))).toBe(note);
  });
  it("changes nothing for a cursor", () => {
    const at = (doc: ProseMirrorNode) => TextSelection.create(doc, place(doc, "free", 1));
    expect(shown(cite(sentence, at).state.doc)).toBe("He wrote that all men are free[n], and left.");
    expect(shown(cite([p()], (doc) => TextSelection.create(doc, 1)).state.doc)).toBe("[n]");
  });
});
