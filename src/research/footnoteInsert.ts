// The one place that puts a footnote into the writing (CONTRACTS K6.9): the Research panel's two buttons, and the
// command of card K9.
import type { Editor } from "@tiptap/react";
import { insertFootnoteMarker } from "../app/citationInsert";
import { editsHeld, noteRefusedEdit } from "../app/saveGate";
import { addCitation } from "./citationActions";
import { emptyResearch } from "./types";

/**
 * Puts a footnote with no source at the caret. Its record rides on the mark, so both are written as one step and one
 * undo takes both back. Gives the footnote's id, or null when the editor refused the change or edits are held: then
 * nothing is written and the focus stays where it was.
 */
export function insertTextFootnote(editor: Editor): string | null {
  // The project would refuse the record, and the mark would stand in the text without one.
  if (editsHeld()) return noteRefusedEdit(), null;
  const id = crypto.randomUUID();
  const marked = insertFootnoteMarker(editor, id, false, {
    label: "Insert footnote",
    amend: (p) => ({ ...p, research: addCitation(p.research ?? emptyResearch(), undefined, () => id).data }),
  });
  if (!marked) return null;
  // Only now, so a refusal moves nothing; then the caret is brought into sight, which needs the keyboard first.
  editor.view.focus();
  editor.commands.scrollIntoView();
  return id;
}
