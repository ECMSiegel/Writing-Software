import { Extension } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import type { Node as ProseNode } from "@tiptap/pm/model";

/** The first and last caret positions inside text blocks, or null when the document has none. */
function textEnds(doc: ProseNode): { start: number; end: number } | null {
  let start: number | null = null;
  let end: number | null = null;
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (start === null) start = pos + 1;
    end = pos + node.nodeSize - 1;
    return false;
  });
  return start === null || end === null ? null : { start, end };
}

/**
 * Cmd+Home and Cmd+End (Ctrl on other systems) move the caret to the very start and very end of
 * the document and scroll there; with Shift the selection grows from where it began. The target
 * is always a position inside a text block, so a picture or a table at either edge never ends up
 * node-selected.
 */
export const DocumentEnds: Extension = Extension.create({
  name: "documentEnds",
  addKeyboardShortcuts() {
    const go = (toEnd: boolean, extend: boolean) => () => {
      const { state } = this.editor;
      const ends = textEnds(state.doc);
      if (!ends) return false;
      const target = toEnd ? ends.end : ends.start;
      // A node selection (picture, table) has no text anchor: start from the nearest caret place.
      const anchor = extend ? TextSelection.near(state.selection.$anchor).anchor : target;
      return this.editor.commands.command(({ tr }) => {
        tr.setSelection(TextSelection.create(tr.doc, anchor, target)).scrollIntoView();
        return true;
      });
    };
    return {
      "Mod-End": go(true, false),
      "Mod-Home": go(false, false),
      "Shift-Mod-End": go(true, true),
      "Shift-Mod-Home": go(false, true),
    };
  },
});
