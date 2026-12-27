import { defineAction } from "../core";
import { footnoteAtCaret } from "../../research/notePeek";
import type { Editor } from "@tiptap/react";

/** The footnote number element next to the caret, or null. Uses the same marker rule as the peek. */
export function markerElementNextToCaret(editor: Editor | null): HTMLElement | null {
  if (!editor) return null;
  const id = footnoteAtCaret(editor);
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
