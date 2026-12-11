import { defineAction } from "../core";
import { markerNextToCaret } from "../../research/notePeek";
import type { Editor } from "@tiptap/react";

/** The footnote number element next to the caret, or null. Uses the same marker rule as the peek. */
export function markerElementNextToCaret(editor: Editor | null): HTMLElement | null {
  if (!editor) return null;
  const markers: { id: string; pos: number }[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "footnoteReference") markers.push({ id: String(node.attrs.id), pos });
  });
  const id = markerNextToCaret(markers, editor.state.selection.from);
  if (!id) return null;
  return editor.view.dom.querySelector<HTMLElement>(`[data-footnote-id="${id}"]`);
}

// Opens the note of the footnote number next to the caret, as a click on the number does. No default key.
defineAction({
  id: "research.openNote",
  label: "Open note at caret",
  group: "Go",
  where: "editor",
  enabled: (ctx) => !!markerElementNextToCaret(ctx.editor),
  run: (ctx) => {
    markerElementNextToCaret(ctx.editor)?.click();
  },
});
