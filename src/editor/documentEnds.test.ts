import { describe, it, expect } from "vitest";
import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { documentExtensions } from "./extensions";
import { shortcutsOf } from "../test/shortcutsOf";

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
  const keys = shortcutsOf(editor, "documentEnds");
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
