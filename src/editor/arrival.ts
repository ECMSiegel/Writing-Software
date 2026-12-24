// Coming back to a section (K11). Every drawn section keeps its place in `placeMemory` current, and an editor that has
// just been drawn is put back there: the line, then the caret, then the keyboard.
import type { Editor } from "@tiptap/react";
import { NodeSelection, Selection, type Transaction } from "@tiptap/pm/state";
import { paginationKey } from "./pageState";
import { capturePlace, placeMemory, type Place } from "./placeMemory";
import { applyPlace, caretLine, drawnIn, followCaret, inFirstLine, linePx, lineSpan, measurePlace } from "./restorePlace";
import { holdLine } from "./useLineHold";

export type Arrival = {
  projectId: string;
  entryId: string;
  /** Only an "undo" or a "jump" may scroll to the caret. */
  from: "open" | "undo" | "jump";
  select?: { from: number; to: number };
  /** Take the keyboard; not without being asked. */
  focus?: boolean;
};

let waiting: Arrival | null = null;
const shown = new Set<{ projectId: string; entryId: string; editor: Editor }>();

/** Asks for `arrival` once its section's editor is drawn. The last one asked for wins. */
export function requestArrival(arrival: Arrival): void {
  waiting = arrival;
}

/** The arrival waiting for this section, once. It goes on waiting while a dialog is open (`flushArrival`). */
export function takeArrival(projectId: string, entryId: string): Arrival | null {
  const arrival = waiting;
  if (arrival?.projectId !== projectId || arrival.entryId !== entryId || document.querySelector(".modal-backdrop")) return null;
  waiting = null;
  return arrival;
}

/** Applies the waiting arrival now, if its section is on screen. It goes on waiting while a dialog or a popover is open,
 *  or while the writer is typing somewhere else (the Find bar, a name box, the search). */
export function flushArrival(): void {
  const editor = [...shown].find((s) => s.projectId === waiting?.projectId && s.entryId === waiting.entryId)?.editor;
  const at = document.activeElement;
  if (!waiting || !editor || !drawnIn(editor) || document.querySelector(".modal-backdrop, .popover")) return;
  if (at?.matches("input, textarea, select, [contenteditable=true]:not(.writing-surface)") && !editor.view.dom.contains(at)) return;
  const arrival = waiting;
  waiting = null;
  applyArrival(editor, arrival);
}

/**
 * Puts the writer back in a drawn section: the one way a stored place is put back, and the one place its fraction
 * becomes pixels. A place whose text has changed since is dropped; then no line moves. `scrollBy` is the pane's own way
 * of scrolling, where it has one. `only: "line"` leaves the caret and the keyboard alone, `only: "caret"` the view.
 * Returns its stop; a jump, or the writer's own input, also ends it.
 */
export function applyArrival(
  editor: Editor,
  { projectId, entryId, from, select, focus }: Arrival,
  how: { scrollBy?: (dy: number) => void; only?: "line" | "caret" } = {},
): () => void {
  const scroller = editor.view.dom.closest<HTMLElement>(".writer-scroll");
  if (!scroller) return () => {};
  // SC-10: in Scroll through sections an undo leaves the view where the writer was.
  const only = how.only ?? (from === "undo" && editor.view.dom.closest(".section-slot") ? "caret" : undefined);
  const kept = capturePlace(projectId, entryId);
  const place = kept && JSON.stringify(kept.content) === JSON.stringify(editor.getJSON()) ? kept : null;
  const { from: head, to } = editor.state.selection;
  let stop = () => {};
  let placed = false;
  applyPlace(editor, place ?? { sel: { from: head, to }, line: { pos: 0, y: 0 }, content: {}, atTop: false },
    { select, focus: !!focus && only !== "line", toCaret: from !== "open" && !only }, {
      restoreLine() {
        if (!place || only === "caret") return;
        const { line, sel, atTop } = place;
        // The top stays the top, unless the caret stood on screen below the first line (as in useLineHold).
        if (atTop && (line.pos !== sel.from || inFirstLine(editor, lineSpan(editor, line.pos)))) {
          if (how.scrollBy) how.scrollBy(-scroller.scrollTop);
          else scroller.scrollTop = 0;
          return;
        }
        const y = linePx(line, scroller.clientHeight);
        const hold = () => {
          editor.on("transaction", changed);
          stop = holdLine(editor, { pos: line.pos, y }, how.scrollBy, () => { editor.off("transaction", changed); });
        };
        const changed = ({ transaction }: { transaction: Transaction }) => {
          // `holdLine` does not end when the caret moves, and would take a jump's scroll back.
          if (placed && (transaction.selectionSet || transaction.scrolledIntoView)) stop();
          else if (transaction.getMeta(paginationKey)) {
            stop(); // page breaks: the line is put back at once, not in the frame after they are painted
            hold();
          }
        };
        hold();
      },
      setCaret(_, range) {
        const { doc, selection, tr } = editor.state;
        if (only === "line") return;
        // As it was made: a letter typed over a text selection around a picture takes the next paragraph too.
        if (!select && place?.made) {
          const made = Selection.fromJSON(doc, place.made);
          if (!made.eq(selection)) editor.view.dispatch(tr.setSelection(made));
          return;
        }
        const size = doc.content.size;
        const at = { from: Math.min(range.from, size), to: Math.min(range.to, size) };
        // Already there: left as it is.
        if (selection.from === at.from && selection.to === at.to) return;
        // Exactly a picture: selected as one, for the same reason.
        const node = doc.nodeAt(at.from);
        if (node && !node.isText && at.from + node.nodeSize === at.to && NodeSelection.isSelectable(node)) editor.commands.setNodeSelection(at.from);
        else editor.commands.setTextSelection(at);
      },
      followCaret() {
        stop(); // one of the two moves the view: the caret's line stays where it now is, or is brought into view
        stop = followCaret(editor, { lineOffset: caretLine(editor, scroller) ?? undefined }) ?? stop;
      },
    });
  placed = true;
  return () => stop();
}

/**
 * App has just registered `editor` for a section. In the next frame it takes the arrival asked for, else (`returns`)
 * the place the section was left at, with the keyboard only when nothing else has it (`focused`: it is the pane being
 * written in). A jump wins: one already waiting (`jump`), or a selection made before that frame.
 */
export function landEditor(editor: Editor, projectId: string, entryId: string,
  { jump, returns, focused }: { jump: boolean; returns: boolean; focused: boolean }): void {
  let jumped = jump;
  const watch = ({ transaction }: { transaction: Transaction }) => { jumped ||= transaction.selectionSet; };
  editor.on("transaction", watch);
  const asked = takeArrival(projectId, entryId);
  const had = document.activeElement;
  requestAnimationFrame(() => {
    editor.off("transaction", watch);
    if (jumped || !drawnIn(editor)) return;
    const at = document.activeElement;
    // Not from a dialog or the Find bar that opened meanwhile.
    if (asked) applyArrival(editor, { ...asked, focus: asked.focus && (at === had || at === document.body) });
    else if (returns && capturePlace(projectId, entryId)) applyArrival(editor, { projectId, entryId, from: "open", focus: focused && at === document.body });
  });
}

/** In Scroll through sections a place is noted once the scrolling rests this long, so a section scrolled past keeps its own. */
const REST_MS = 150;

/**
 * Keeps the section's place current from the frame after its editor was drawn (once it has been put back) until the
 * returned stop. The text is read only when somebody asks for the place, and at the stop, which also lets go of the
 * editor.
 */
export function trackPlace(projectId: string, entryId: string, editor: Editor): () => void {
  const scroller = editor.view.dom.closest<HTMLElement>(".writer-scroll");
  if (!scroller) return () => {};
  const slot = editor.view.dom.closest(".section-slot");
  const own = { projectId, entryId, editor };
  let place: Place | null = null;
  let timer = 0;
  // Among many sections, the one at the top of the view, and the one being written in while its caret is on screen.
  const isRead = () => {
    if (!slot || (editor.isFocused && caretLine(editor, scroller) !== null)) return true;
    const { top } = scroller.getBoundingClientRect();
    const above = slot.previousElementSibling;
    return slot.getBoundingClientRect().bottom > top && !(above && above.getBoundingClientRect().bottom > top);
  };
  const note = () => {
    if (!drawnIn(editor) || !scroller.clientHeight || !isRead()) return;
    place = { ...measurePlace(editor), get content() { return editor.getJSON(); } };
    placeMemory.set(projectId, entryId, place);
  };
  const cancel = () => (slot ? clearTimeout(timer) : cancelAnimationFrame(timer));
  const soon = () => {
    cancel();
    timer = slot ? window.setTimeout(note, REST_MS) : requestAnimationFrame(note);
  };
  const onTransaction = ({ transaction }: { transaction: Transaction }) => {
    if (place) {
      const { selection } = editor.state;
      place.sel = { from: selection.from, to: selection.to };
      place.made = selection.toJSON();
      place.line = { ...place.line, pos: transaction.mapping.map(place.line.pos) };
    }
    soon();
  };
  const resized = new ResizeObserver(soon);
  shown.add(own);
  resized.observe(scroller);
  editor.on("transaction", onTransaction);
  scroller.addEventListener("scroll", soon, { passive: true });
  soon();
  return () => {
    cancel();
    shown.delete(own);
    editor.off("transaction", onTransaction);
    scroller.removeEventListener("scroll", soon);
    resized.disconnect();
    // Not measured again: in the commit that takes the section away the pane is already changing its height.
    // Nor over a place somebody else has recorded since.
    if (place && placeMemory.get(projectId, entryId) === place) placeMemory.set(projectId, entryId, { ...place });
  };
}
