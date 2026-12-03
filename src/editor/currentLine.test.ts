import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { documentExtensions } from "./extensions";
import { currentLineDecorations } from "./currentLine";

// MY56: the block holding the caret gets the class "current-line" as a node decoration.
const schema = getSchema(documentExtensions());
const doc = (...texts: string[]) =>
  schema.node("doc", null, texts.map((t) => schema.node("paragraph", null, t ? [schema.text(t)] : [])));

function stateWithCaretIn(index: number, texts: string[], offset = 1) {
  const d = doc(...texts);
  // Position of the first character of paragraph `index`: each earlier paragraph adds its size.
  let pos = 0;
  for (let i = 0; i < index; i++) pos += d.child(i).nodeSize;
  const state = EditorState.create({ doc: d, schema });
  return state.apply(state.tr.setSelection(TextSelection.create(d, pos + offset)));
}

describe("currentLineDecorations", () => {
  it("decorates only the paragraph holding the caret", () => {
    const state = stateWithCaretIn(1, ["first line", "second line", "third"]);
    const found = currentLineDecorations(state).find();
    expect(found).toHaveLength(1);
    expect((found[0] as unknown as { type: { attrs: Record<string, string> } }).type.attrs.class).toBe("current-line");
    expect(found[0].from).toBe(state.doc.child(0).nodeSize);
    expect(found[0].to).toBe(state.doc.child(0).nodeSize + state.doc.child(1).nodeSize);
  });

  it("decorates an empty paragraph the caret is in", () => {
    const state = stateWithCaretIn(0, [""], 1);
    expect(currentLineDecorations(state).find()).toHaveLength(1);
  });

  it("decorates the caret's paragraph when the selection is a range", () => {
    const d = doc("alpha", "beta");
    const state = EditorState.create({ doc: d, schema });
    const range = state.apply(state.tr.setSelection(TextSelection.create(d, 9, 2)));
    const found = currentLineDecorations(range).find();
    expect(found).toHaveLength(1);
    expect(found[0].from).toBe(0);
  });
});
