import { afterEach, describe, expect, it } from "vitest";
import { Editor, Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { holdEdits, setGateDomForTesting } from "../app/saveGate";
import { documentExtensions } from "../editor/extensions";
import { insertTextFootnote } from "./footnoteInsert";

let editor: Editor | undefined;
afterEach(() => editor?.destroy());

/** A headless editor; `refuses` turns down every change of its words. */
function headless(refuses: boolean): Editor {
  const held = new Plugin({ filterTransaction: (tr) => !refuses || !tr.docChanged });
  editor = new Editor({
    element: null,
    content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "word" }] }] },
    extensions: [...documentExtensions(), Extension.create({ name: "held", addProseMirrorPlugins: () => [held] })],
  });
  // A headless editor runs no plugins: give it the ones a mounted editor has.
  editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
  return editor;
}

describe("insertTextFootnote", () => {
  it("returns null and leaves the words alone when the editor refuses the change", () => {
    const held = headless(true);
    const before = held.getJSON();
    expect(insertTextFootnote(held)).toBeNull();
    expect(held.getJSON()).toEqual(before);
  });

  it("puts no mark in while edits are held: the project would refuse its record", async () => {
    const none = () => {};
    setGateDomForTesting({ root: () => null, active: () => null, selection: () => none, listen: () => none });
    const open = headless(false);
    const before = open.getJSON();
    const release = (await holdEdits())!;
    expect(insertTextFootnote(open)).toBeNull();
    expect(open.getJSON()).toEqual(before);
    release();
    setGateDomForTesting(null);
  });
});
