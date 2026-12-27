// Reading a place from a drawn editor and putting it back: the line, then the caret, then the keyboard (K11.3).
import type { Editor } from "@tiptap/react";
import type { RevealCaret } from "./reveal";
import { Selection } from "@tiptap/pm/state";
import { drawnSpan } from "../caretScroll";
import { reportsUnzoomedRects, totalZoom } from "../components/floating";
import { caretIntoView } from "./sectionCrossing";
import { placeMemory, type Place } from "./placeMemory";

/** Whether the editor has a view attached to the page (tiptap's `view` throws while an editor has none). */
export function drawnIn(editor: Editor): boolean {
  try {
    return editor.view.dom.isConnected;
  } catch {
    return false;
  }
}

/** SC-23: the caret at the section's start, end or kept selection, and focus (unless told not to), with no scroll of its own. */
export function placeCaret(editor: Editor, caret: RevealCaret, focus: boolean) {
  const { state, view } = editor;
  if (caret !== "keep") view.dispatch(state.tr.setSelection(caret === "start" ? Selection.atStart(state.doc) : Selection.atEnd(state.doc)));
  if (focus) view.focus(); // ProseMirror focuses with preventScroll
}

// WebKit can drop focus to the body when React finishes mounting the
// editor. Restore it before the next key, unless focus has moved elsewhere.
// It also scrolls to an off-screen caret, `preventScroll` or not: the view is put back.
export function focusMounted(editor: Editor) {
  const scroller = editor.view.dom.closest(".writer-scroll");
  const top = scroller?.scrollTop;
  editor.view.focus();
  if (scroller && scroller.scrollTop !== top) scroller.scrollTop = top!;
  queueMicrotask(() => {
    if (!editor.isDestroyed && drawnIn(editor) && document.activeElement === document.body)
      editor.view.focus();
  });
}

/** Gives the keyboard back to `el` when it is a writing surface, its caret and its view as they were; false for the rest. */
export function focusText(el: Element | null | undefined): boolean {
  const editor = (el as { editor?: Editor } | null | undefined)?.editor;
  if (editor) focusMounted(editor);
  return !!editor;
}

/** The top and bottom of the line at `pos` in drawn pixels; null where nothing is drawn (a hidden block). An engine
 *  says "no rectangle" with an all-zero one, and WebKit also does so at the end of a right-to-left paragraph: the
 *  line is then the one of the character before. Between blocks it is the edge of whichever neighbour is drawn. */
export function lineSpan(editor: Editor, pos: number) {
  const { view, state } = editor;
  const measure = (at: number, side?: number) => {
    const rect = view.coordsAtPos(at, side);
    return rect.top || rect.bottom || rect.left || rect.right ? rect : null;
  };
  let rect = measure(pos);
  if (!rect) {
    const $pos = state.doc.resolve(pos);
    if (!$pos.parent.isTextblock) rect = measure(pos, -1);
    else if (pos === $pos.end()) for (let at = pos - 1; !rect && at >= $pos.start(); at--) rect = measure(at);
  }
  return rect && drawnSpan({ start: rect.top, end: rect.bottom }, totalZoom(view.dom), reportsUnzoomedRects());
}

/** The middle of the line at `pos` below the scroller's top, as a fraction of its height; null where nothing is drawn. */
export function relativeLine(editor: Editor, scroller: HTMLElement, pos = editor.state.selection.from) {
  const line = lineSpan(editor, pos);
  if (!line) return null;
  const bounds = scroller.getBoundingClientRect();
  return ((line.start + line.end) / 2 - bounds.top) / bounds.height;
}

/** `relativeLine` of the caret; null while it is off screen. */
export function caretLine(editor: Editor, scroller: HTMLElement) {
  const offset = relativeLine(editor, scroller);
  return offset !== null && offset > 0 && offset < 1 ? offset : null;
}

export function visibleLine(editor: Editor) {
  const scroller = editor.view.dom.closest<HTMLElement>(".writer-scroll");
  return (scroller && caretLine(editor, scroller)) ?? 0.5;
}

/** Whether `line` is in the section's first line: a quarter of its run is above that line's foot. A smaller run starts
 *  lower than the run the line is measured from (a subscript after a superscript shares 0.3 with it, single-spaced
 *  lines at most 0.17). */
export const inFirstLine = (editor: Editor, line: ReturnType<typeof lineSpan>) =>
  !!line && (3 * line.start + line.end) / 4 <= (lineSpan(editor, Selection.atStart(editor.state.doc).head)?.end ?? 0);

/** Follow a restored selection through WebKit focus scrolling, resize and
 * pagination. Stop on user input, even if the selection itself stays put. */
export function followCaret(editor: Editor, { lineOffset, schedule = requestAnimationFrame }: {
  lineOffset?: number;
  schedule?: (step: () => void) => void;
} = {}) {
  const scroller = editor.view.dom.closest<HTMLElement>(".writer-scroll");
  if (!scroller) return;
  const selection = editor.state.selection;
  const controller = new AbortController();
  const stop = () => controller.abort();
  for (const event of ["wheel", "pointerdown", "keydown", "touchstart"]) {
    scroller.addEventListener(event, stop, { signal: controller.signal, passive: true, capture: true });
  }
  let height = -1;
  let still = 0;
  let frames = 0;
  const step = () => {
    if (controller.signal.aborted || editor.isDestroyed || !drawnIn(editor) || !editor.state.selection.eq(selection)) return stop();
    if (lineOffset !== undefined && scroller.clientHeight > 0) {
      scroller.scrollTop += ((relativeLine(editor, scroller) ?? lineOffset) - lineOffset) * scroller.clientHeight;
    }
    caretIntoView(editor, (delta) => { scroller.scrollTop += delta; });
    still = scroller.scrollHeight === height ? still + 1 : 0;
    height = scroller.scrollHeight;
    if (++frames < 60 && (frames < 8 || still < 3)) schedule(step);
    else stop();
  };
  step();
  return stop;
}

/** The first position whose line's middle is below the view's top (`below`, a fraction of its height, skips a pinned
 *  ruler strip): found by halving, on the rects the editor draws.
 *  Halving needs text that only runs down the page, and the next cell of a table starts higher up again. So a table
 *  counts as one step, by where it ends, and the one at the view's top is searched cell by cell for its highest line.
 *  Positions where nothing is drawn are passed over; when none after the view's top is drawn, the last one above it. */
export function topLine(editor: Editor, scroller: HTMLElement, below = 0) {
  const { doc } = editor.state;
  const y = (pos: number) => {
    const line = relativeLine(editor, scroller, pos);
    return line === null ? null : line - below;
  };
  const first = (from: number, to: number, at = (pos: number) => pos) => {
    const drawn = (pos: number, end: number) => {
      while (pos < end && y(at(pos)) === null) pos++;
      return pos;
    };
    const last = to;
    let above = from;
    while (from < to) {
      const mid = (from + to) >> 1;
      const probe = drawn(mid, to);
      if (probe < to && y(at(probe))! < 0) from = (above = probe) + 1;
      else to = mid;
    }
    from = drawn(from, last);
    return y(at(from)) === null ? above : from;
  };
  const tableAt = (pos: number) => {
    const $pos = doc.resolve(pos);
    for (let d = $pos.depth; d > 0; d--) if ($pos.node(d).type.name === "table") return { from: $pos.start(d), after: $pos.after(d) };
    return null;
  };
  const found = first(0, doc.content.size, (pos) => tableAt(pos)?.after ?? pos);
  const table = tableAt(found);
  if (!table) return found;
  let top = table.after; // when only the table's edge is still in view
  let topY = y(top) ?? Infinity;
  doc.nodesBetween(table.from, table.after - 1, (node, pos) => {
    if (node.type.name !== "tableCell" && node.type.name !== "tableHeader") return true;
    const end = pos + node.nodeSize - 1;
    if ((y(end) ?? 0) < 0 || (y(pos + 1) ?? 0) >= topY) return false; // all of it above the view, or below the line found so far
    const line = first(pos + 1, end);
    const lineY = y(line) ?? -1;
    if (lineY >= 0 && lineY < topY) [top, topY] = [line, lineY];
    return false;
  });
  return top;
}

/** Where the writer is in the live, drawn editor: the caret's line while it is on screen, else the line at the top of
 *  the view. Without the text, which is slow to read. */
export function measurePlace(editor: Editor): Omit<Place, "content"> {
  const scroller = editor.view.dom.closest<HTMLElement>(".writer-scroll")!;
  const { selection } = editor.state;
  const { from, to } = selection;
  let pos = from;
  let y = caretLine(editor, scroller);
  if (y === null) {
    pos = topLine(editor, scroller);
    y = relativeLine(editor, scroller, pos) ?? 0; // 0: nothing in the section is drawn
  }
  return { sel: { from, to }, made: selection.toJSON(), line: { pos, y }, atTop: scroller.scrollTop < 1 };
}

/** Measures the place and remembers it with the section's text. */
export function recordPlace(projectId: string, entryId: string, editor: Editor): Place {
  const place: Place = { ...measurePlace(editor), content: editor.getJSON() };
  placeMemory.set(projectId, entryId, place);
  return place;
}

/** A stored line in pixels below the top of a view `height` px high (K11.4). */
export const linePx = (line: Place["line"], height: number): number => line.y * height;

export type PlaceOps = {
  restoreLine(editor: Editor, place: Place): void;
  setCaret(editor: Editor, range: { from: number; to: number }): void;
  focus(editor: Editor): void;
  followCaret(editor: Editor): void;
};

/** `restoreLine` has no default: the one that puts a line back is the caller's (A3). */
export function applyPlace(
  editor: Editor,
  place: Place,
  over: { select?: { from: number; to: number }; focus?: boolean; toCaret?: boolean } = {},
  ops: Pick<PlaceOps, "restoreLine" | "setCaret" | "followCaret"> & Partial<PlaceOps>,
): void {
  const { restoreLine, setCaret, focus = focusMounted, followCaret: follow } = ops;
  restoreLine(editor, place);
  setCaret(editor, over.select ?? place.sel); // no scroll of its own
  if (over.focus !== false) focus(editor);
  if (over.toCaret) follow(editor);
}
