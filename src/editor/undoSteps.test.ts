import { afterEach, describe, expect, it } from "vitest";
import { Editor, type JSONContent } from "@tiptap/react";
import { undo } from "@tiptap/pm/history";
import { TextSelection } from "@tiptap/pm/state";
import { documentExtensions } from "./extensions";
import { runAction } from "../actions/registry";
import type { AppContext } from "../actions/context";

// MY46b: Block quote, Heading 1 and Heading 2 start their own undo step, so one Undo keeps the typing before them.
const editors: Editor[] = [];
function make(content: JSONContent) {
  const editor = new Editor({ element: null, content, extensions: [...documentExtensions()] });
  // A headless editor runs no plugins: give it the ones a mounted editor has.
  editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
  editors.push(editor);
  return editor;
}
afterEach(() => { for (const e of editors.splice(0)) e.destroy(); });

const empty = (): JSONContent => ({ type: "doc", content: [{ type: "paragraph" }] });

/** Types text at the caret of the (single) paragraph, as a person would, with no pause before the next step. */
function type(editor: Editor, text: string) {
  const { tr } = editor.state;
  tr.setSelection(TextSelection.create(tr.doc, 1));
  tr.insertText(text, 1);
  editor.view.dispatch(tr);
}

function run(editor: Editor, id: string) {
  const ctx = { editor } as unknown as AppContext;
  expect(runAction(id, ctx)).toBe(true);
}

/** The blocks in the document as "type:text", so a test can read what is there without attributes. */
function blocks(editor: Editor): string[] {
  const out: string[] = [];
  editor.state.doc.forEach((node) => out.push(`${node.type.name}:${node.textContent}`));
  return out;
}

function undoOnce(editor: Editor) {
  undo(editor.state, (tr) => editor.view.dispatch(tr));
}

describe("one Undo after typing and a format step", () => {
  it("Heading 1 starts its own step: one Undo keeps the typed text", () => {
    const e = make(empty());
    type(e, "Typed text");
    run(e, "heading1");
    expect(blocks(e)).toEqual(["heading:Typed text", "paragraph:"]);
    undoOnce(e);
    expect(blocks(e)).toEqual(["paragraph:Typed text"]);
  });

  it("Heading 2 starts its own step: one Undo keeps the typed text", () => {
    const e = make(empty());
    type(e, "Typed text");
    run(e, "heading2");
    expect(blocks(e)).toEqual(["heading:Typed text", "paragraph:"]);
    undoOnce(e);
    expect(blocks(e)).toEqual(["paragraph:Typed text"]);
  });

  it("Block quote after Enter starts its own step: one Undo keeps the typed text and the empty paragraph", () => {
    const e = make(empty());
    type(e, "Typed text");
    e.commands.splitBlock();
    run(e, "blockquote");
    expect(blocks(e)).toEqual(["paragraph:Typed text", "blockquote:", "paragraph:"]);
    undoOnce(e);
    expect(blocks(e)).toEqual(["paragraph:Typed text", "paragraph:"]);
  });
});
