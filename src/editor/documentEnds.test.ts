import { describe, it, expect } from "vitest";
import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { documentExtensions } from "./extensions";

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const cell = (text: string) => ({ type: "tableCell", content: [p(text)] });
const table = {
  type: "table",
  content: [{ type: "tableRow", content: [cell("c1"), cell("c2")] }],
};

function makeEditor(content: unknown[]) {
  return new Editor({
    element: null,
    extensions: documentExtensions(),
    content: { type: "doc", content } as never,
  });
}

/** Runs the extension's own binding for Mod+key (the same way indent.test.ts runs a keymap). */
function press(editor: Editor, key: "Home" | "End", shiftKey = false) {
  const ext = editor.extensionManager.extensions.find((item) => item.name === "documentEnds");
  if (!ext) return false;
  const keys = (ext.config.addKeyboardShortcuts as any).call({
    name: ext.name,
    options: ext.options,
    storage: ext.storage,
    editor,
  });
  return !!keys[`${shiftKey ? "Shift-" : ""}Mod-${key}`]?.();
}

function caretIn(editor: Editor, text: string, offset: number) {
  let pos = -1;
  editor.state.doc.descendants((node, at) => {
    if (pos < 0 && node.isText && node.text === text) pos = at + offset;
  });
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos)));
}

const textEnd = (editor: Editor, text: string) => {
  let end = -1;
  editor.state.doc.descendants((node, at) => {
    if (node.isText && node.text === text) end = at + node.nodeSize;
  });
  return end;
};

describe("DocumentEnds: Mod-Home and Mod-End", () => {
  it("Mod-End puts the caret at the end of the last paragraph", () => {
    const editor = makeEditor([p("one"), p("two"), p("three")]);
    caretIn(editor, "two", 1);
    expect(press(editor, "End")).toBe(true);
    expect(editor.state.selection.empty).toBe(true);
    expect(editor.state.selection.from).toBe(textEnd(editor, "three"));
  });

  it("Mod-Home puts the caret at the start of the first paragraph", () => {
    const editor = makeEditor([p("one"), p("two"), p("three")]);
    caretIn(editor, "two", 1);
    expect(press(editor, "Home")).toBe(true);
    expect(editor.state.selection.empty).toBe(true);
    expect(editor.state.selection.from).toBe(1);
  });

  it("Shift-Mod-End selects from the caret to the end, Shift-Mod-Home to the start", () => {
    const editor = makeEditor([p("one"), p("two"), p("three")]);
    caretIn(editor, "two", 1);
    const from = editor.state.selection.from;
    expect(press(editor, "End", true)).toBe(true);
    expect(editor.state.selection.anchor).toBe(from);
    expect(editor.state.selection.head).toBe(textEnd(editor, "three"));
    caretIn(editor, "two", 1);
    expect(press(editor, "Home", true)).toBe(true);
    expect(editor.state.selection.anchor).toBe(from);
    expect(editor.state.selection.head).toBe(1);
  });

  it("a table or a picture at the edge of the document never gives a node selection", () => {
    const editor = makeEditor([{ type: "image", attrs: { src: "x.png" } }, p("body"), table]);
    caretIn(editor, "body", 2);
    expect(press(editor, "End")).toBe(true);
    expect(editor.state.selection).toBeInstanceOf(TextSelection);
    expect(editor.state.selection.from).toBe(textEnd(editor, "c2"));
    expect(press(editor, "Home")).toBe(true);
    expect(editor.state.selection).toBeInstanceOf(TextSelection);
    expect(editor.state.selection.from).toBe(editor.state.doc.firstChild!.nodeSize + 1);
  });

  it("does nothing when the document holds no text block", () => {
    const editor = makeEditor([{ type: "image", attrs: { src: "x.png" } }]);
    let textblocks = 0;
    editor.state.doc.descendants((node) => { if (node.isTextblock) textblocks++; });
    expect(textblocks).toBe(0);
    expect(press(editor, "End")).toBe(false);
    expect(press(editor, "Home")).toBe(false);
  });
});
