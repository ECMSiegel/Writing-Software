// SC-12: in Scroll through sections, an arrow key at a section's edge carries on into the next or
// previous section (master default SCD-7). Pure: the caller (the body's key handling) supplies
// `atVisualEdge` from `view.endOfTextblock("up" | "down")` and moves the caret itself.
import type { EditorState } from "@tiptap/pm/state";

/**
 * Which neighbour an arrow key leaves for, or null to leave the key to the editor.
 * - Only an empty selection (a text caret or a gap cursor) without Shift ever leaves.
 * - Left and Right (read as backward and forward in the document) leave from the very first or
 *   very last caret position: nothing of the section lies before or after it.
 * - Up and Down leave when `atVisualEdge` is true (the caret is on its block's first or last
 *   line) and the caret's text block is the section's very first or very last one; a caret
 *   between blocks (a gap cursor) counts as its own block.
 */
export function edgeMove(
  state: EditorState,
  key: "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight",
  shift: boolean,
  atVisualEdge: boolean,
): "previous" | "next" | null {
  const { selection, doc } = state;
  if (shift || !selection.empty) return null;
  const $head = selection.$head;
  const backward = key === "ArrowUp" || key === "ArrowLeft";
  let from = $head.pos;
  let to = $head.pos;
  if (key === "ArrowUp" || key === "ArrowDown") {
    if (!atVisualEdge) return null;
    if ($head.parent.inlineContent) {
      from = $head.start();
      to = $head.end();
    }
  }
  // A position equal to its depth has only opening tokens before it: nothing of the section
  // precedes it. Likewise for the closing tokens after it at the end.
  if (backward) return from === $head.depth ? "previous" : null;
  return to === doc.content.size - $head.depth ? "next" : null;
}
