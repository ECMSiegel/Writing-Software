// SC-12 (T1060 ruling 2): an arrow key at a section's edge moves the caret as in one manuscript. The caret's new line
// stays where it is when it is on screen; otherwise the pane scrolls only as far as that line needs, with the margin
// the editor keeps (ProseMirror's scrollMargin and scrollThreshold, which the sticky ruler sets), by the window's own
// scroll so that its anchor and SC-23b's hold keep it.
import type { Editor } from "@tiptap/react";
import { Selection } from "@tiptap/pm/state";
import { drawnSpan, scrollDelta } from "../caretScroll";
import { reportsUnzoomedRects, totalZoom } from "../components/floating";

const side = (v: unknown, name: "top" | "bottom", fallback: number) =>
  typeof v === "number" ? v : v && typeof v === "object" ? ((v as Record<string, number>)[name] ?? fallback) : fallback;

/** How far `scroller` must scroll (drawn px, positive = down) to show the line at `pos`; 0 when it is on screen. */
function lineDelta(editor: Editor, pos: number, scroller: HTMLElement): number {
  const { view } = editor;
  const c = view.coordsAtPos(pos, 1);
  const line = drawnSpan({ start: c.top, end: c.bottom }, totalZoom(view.dom), reportsUnzoomedRects());
  const b = scroller.getBoundingClientRect();
  const margin = view.someProp("scrollMargin");
  const threshold = view.someProp("scrollThreshold");
  return scrollDelta(line, { start: b.top, end: b.bottom },
    { start: side(threshold, "top", 0), end: side(threshold, "bottom", 0) },
    { start: side(margin, "top", 5), end: side(margin, "bottom", 5) });
}

/** The pane's scroller around a section's editor. */
const scrollerOf = (editor: Editor) => editor.view.dom.closest<HTMLElement>(".writer-scroll");

/** Brings the caret's line into view by `scrollBy` (the window's own scroll), only as far as it needs. */
export function caretIntoView(editor: Editor, scrollBy: (delta: number) => void): void {
  const scroller = scrollerOf(editor);
  const delta = scroller ? lineDelta(editor, editor.state.selection.head, scroller) : 0;
  if (delta) scrollBy(delta);
}

/**
 * Puts the caret at the start or end of a drawn neighbour and focuses it without a scroll of its own, then scrolls
 * only as far as the caret's line needs. Returns false, having done nothing, when the neighbour is far out of view:
 * the line the caret leaves (`from`'s) is off screen and the line it would land on is more than one view away. The
 * caller reveals the section instead. From a line on screen the neighbour is always next to the view, however tall
 * the rest of a sheet in Page view.
 */
export function crossInto(editor: Editor, caret: "start" | "end", scrollBy: (delta: number) => void, from: Editor | null): boolean {
  const { state, view } = editor;
  const scroller = scrollerOf(editor);
  if (!scroller) return false;
  const selection = caret === "start" ? Selection.atStart(state.doc) : Selection.atEnd(state.doc);
  const delta = lineDelta(editor, selection.head, scroller);
  if (Math.abs(delta) > scroller.clientHeight && !(from && lineDelta(from, from.state.selection.head, scroller) === 0)) return false;
  view.dispatch(state.tr.setSelection(selection));
  view.focus(); // ProseMirror focuses with preventScroll
  if (delta) scrollBy(delta);
  return true;
}
