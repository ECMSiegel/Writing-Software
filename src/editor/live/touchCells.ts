// Tables by a finger: picking cells and pulling a column's edge.
import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { CellSelection, TableMap, cellAround, columnResizingPluginKey, inSameTable } from "@tiptap/pm/tables";
import { drawnBox } from "../../components/floating";
import type { LivePart } from "./index";

/** How near a column's edge a finger must be, in px on screen. */
const NEAR = 14;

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
      let edge: { cell: number; x: number; y: number; pulling: boolean } | null = null;
      // The table library hears only a mouse: it is told of the finger as one.
      const mouse = (type: string, { clientX, clientY }: Touch, to: EventTarget = window) =>
        to.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY, buttons: 1 }));
      const letGo = (view: EditorView, event: TouchEvent) => {
        if (edge?.pulling) {
          mouse("mouseup", event.changedTouches[0]);
          view.dispatch(view.state.tr.setMeta(columnResizingPluginKey, { setHandle: -1 }));
        }
        edge = null;
        return false;
      };
      return [new Plugin({
        props: {
          handleDOMEvents: {
            pointerdown(_, event) {
              touch = event.pointerType !== "mouse";
              return false;
            },
            touchstart(view, event) {
              const finger = event.touches[0];
              const cell = event.touches.length === 1 ? edgeUnder(view, finger) : -1;
              edge = cell < 0 ? null : { cell, x: finger.clientX, y: finger.clientY, pulling: false };
              return false;
            },
            // Only a move sideways pulls the edge. A tap, a hold and a scroll that begin there stay what they are.
            touchmove(view, event) {
              if (!edge) return false;
              const finger = event.touches[0];
              if (!edge.pulling) {
                if (event.touches.length > 1 || Math.abs(finger.clientX - edge.x) <= Math.abs(finger.clientY - edge.y)) {
                  edge = null;
                  return false;
                }
                edge.pulling = true;
                view.dispatch(view.state.tr.setMeta(columnResizingPluginKey, { setHandle: edge.cell }));
                mouse("mousedown", finger, finger.target);
              }
              event.preventDefault();
              mouse("mousemove", finger);
              return true;
            },
            touchend: letGo,
            touchcancel: letGo,
          },
          // A mouse drags over the cells; on an iPad the handles of the selection are dragged, and the page hears only
          // that the selection changed. One that reaches from a cell into another picks the cells between them.
          createSelectionBetween(view, $anchor, $head) {
            const { doc, selection } = view.state;
            if (!touch || $anchor.pos === $head.pos || $head.doc !== doc) return null;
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
