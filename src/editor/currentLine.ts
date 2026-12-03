import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

// MY56: marks the paragraph (or heading) holding the caret with the class "current-line".
// The tint itself is CSS and shows only while the "Highlight the current line" setting is on.
export function currentLineDecorations(state: EditorState): DecorationSet {
  const { $head } = state.selection;
  const block = $head.parent;
  if (!block.isTextblock) return DecorationSet.empty;
  const from = $head.before();
  return DecorationSet.create(state.doc, [
    Decoration.node(from, from + block.nodeSize, { class: "current-line" }),
  ]);
}

export const CurrentLine = Extension.create({
  name: "currentLine",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("currentLine"),
        props: { decorations: currentLineDecorations },
      }),
    ];
  },
});
