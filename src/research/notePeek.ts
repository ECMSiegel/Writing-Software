import type { Editor } from "@tiptap/react";
import { marginFit } from "../components/floating";

/** How long the pointer rests on a footnote number before its note shows. */
export const peekDelay = 350;
export const PEEK_MIN = 160;
export const PEEK_MAX = 280;

/** Widest peek (160 to 280 px) that leaves the 16 px gap on each side of it in a right margin of
 * `marginPx`; null when the margin is too narrow, and then nothing shows. */
export function peekWidth(marginPx: number): number | null {
  const { width } = marginFit("right", marginPx, PEEK_MAX);
  return width >= PEEK_MIN ? width : null;
}

/** The footnote marker the caret touches: the one just before it, else the one just after. A marker
 * is one position wide, so `pos` is where it starts. */
export function markerNextToCaret(markers: { id: string; pos: number }[], caret: number): string | null {
  return markers.find((m) => m.pos + 1 === caret)?.id ?? markers.find((m) => m.pos === caret)?.id ?? null;
}

/** The id of the footnote number the editor's caret touches. */
export function footnoteAtCaret(editor: Editor): string | null {
  const markers: { id: string; pos: number }[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "footnoteReference") markers.push({ id: node.attrs.id, pos });
  });
  return markerNextToCaret(markers, editor.state.selection.from);
}
