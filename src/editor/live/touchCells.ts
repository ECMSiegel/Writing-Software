// Tables by a finger: picking cells and pulling a column's edge.
import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { CellSelection, TableMap, cellAround, columnResizingPluginKey, inSameTable } from "@tiptap/pm/tables";
import { drawnBox } from "../../components/floating";
import { isTouch } from "../../components/touchHold";
import type { LivePart } from "./index";

/** How near a column's edge a finger must be, in px on screen. */
const NEAR = 14;
/** A finger that has gone less far than this, in px, or that rested this long first, in ms, does not pull: that is a tap,
 *  or a hold, and a hold in the text is iPadOS's. */
const SLOP = 5;
const REST = 450;

/** The cell whose right edge is under a finger, by its place in the document; -1: none, or the table's own left edge. */
function edgeUnder(view: EditorView, { clientX, target }: Touch): number {
  const dom = (target as Element).closest?.("td, th");
  const $cell = dom && view.dom.contains(dom) ? cellAround(view.state.doc.resolve(view.posAtDOM(dom, 0))) : null;
  if (!dom || !$cell) return -1;
  const { left, right } = drawnBox(dom);
  if (right - clientX <= NEAR) return $cell.pos;
  if (clientX - left > NEAR) return -1;
  const map = TableMap.get($cell.node(-1));
  const start = $cell.start(-1);
  const at = map.map.indexOf($cell.pos - start);
  return at % map.width ? start + map.map[at - 1] : -1;
}

export const part: LivePart = {
  build: () => Extension.create({
    name: "touchCells",
    addProseMirrorPlugins() {
      let touch = false; // the latest press in this text was a finger or a pencil
      let composing = false;
      let edge: { cell: number; x: number; y: number; since: number; pulled?: Touch } | null = null;
      // The table library hears only a mouse: it is told of the finger as one.
      const mouse = (type: string, { clientX, clientY }: Touch, to: EventTarget = window) =>
        to.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY, buttons: 1 }));
      const letGo = (view: EditorView) => {
        const pulled = edge?.pulled;
        edge = null;
        if (!pulled) return false;
        mouse("mouseup", pulled);
        view.dispatch(view.state.tr.setMeta(columnResizingPluginKey, { setHandle: -1 }));
        return false;
      };
      // Only a move sideways, begun at once, pulls the edge. A tap, a hold and a scroll that begin there stay what they are.
      const pull = (view: EditorView, event: TouchEvent) => {
        if (!edge) return;
        const finger = event.touches[0];
        if (!edge.pulled) {
          const [x, y] = [Math.abs(finger.clientX - edge.x), Math.abs(finger.clientY - edge.y)];
          if (event.timeStamp - edge.since > REST) edge = null;
          else if (Math.max(x, y) < SLOP) return;
          else if (x <= y || !event.cancelable) edge = null;
          if (!edge) return;
          view.dispatch(view.state.tr.setMeta(columnResizingPluginKey, { setHandle: edge.cell }));
          mouse("mousedown", finger, finger.target);
        }
        edge.pulled = finger;
        event.preventDefault();
        mouse("mousemove", finger);
      };
      return [new Plugin({
        // Not one of the handlers below: ProseMirror hears `touchmove` as a passive listener, which cannot stop the scroll.
        view(view) {
          const move = (event: TouchEvent) => pull(view, event);
          view.dom.addEventListener("touchmove", move, { passive: false });
          return { destroy: () => view.dom.removeEventListener("touchmove", move) };
        },
        props: {
          handleDOMEvents: {
            pointerdown(_, event) {
              touch = isTouch(event);
              return false;
            },
            touchstart(view, event) {
              letGo(view); // a second finger ends a pull
              const finger = event.touches[0];
              // With words selected, a finger there may be on one of the selection's handles.
              const cell = event.touches.length === 1 && view.state.selection.empty ? edgeUnder(view, finger) : -1;
              if (cell >= 0) edge = { cell, x: finger.clientX, y: finger.clientY, since: event.timeStamp };
              return false;
            },
            touchend: letGo,
            touchcancel: letGo,
            compositionstart() {
              composing = true;
              return false;
            },
            compositionend() {
              composing = false;
              return false;
            },
          },
          // A mouse drags over the cells; on an iPad the handles of the selection are dragged, and the page hears only
          // that the selection changed. One that reaches from a cell into another picks the cells between them. Not for
          // words being composed (dictation, Japanese): they go where the page's own selection is, as after a mouse.
          createSelectionBetween(view, $anchor, $head) {
            const { doc, selection } = view.state;
            if (!touch || composing || $anchor.pos === $head.pos || $head.doc !== doc) return null;
            const ends = [cellAround($head), cellAround($anchor)];
            // Once cells are picked, the page's own selection is the last one's text: the end that has left it leads on.
            const picked = selection instanceof CellSelection ? selection : null;
            const from = picked ? picked.$anchorCell : ends[1];
            const to = picked ? ends.find((cell) => cell && cell.pos !== picked.$headCell.pos) ?? picked.$headCell : ends[0];
            if (!from || !to || !inSameTable(from, to) || (!picked && from.pos === to.pos)) return null;
            return new CellSelection(from, to);
          },
        },
      })];
    },
  }),
};
