// The right-click menu of selected words (K6): which presses and keys open it. A press on selected words changes
// nothing; every other press is left to the editor and the Mac.
import { Extension } from "@tiptap/core";
import { AllSelection, Plugin, TextSelection, type EditorState } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { reportsUnzoomedRects, totalZoom } from "../../components/floating";
import { isMacPlatform } from "../../shortcuts/platform";
import { posAtPoint } from "../blankClick";
import type { LivePart } from "./index";

/** Words are selected: running text or everything, not cells, and not a picture or a mark alone. */
export const wordsSelected = ({ selection, doc }: EditorState) =>
  (selection instanceof TextSelection || selection instanceof AllSelection) && !!doc.textBetween(selection.from, selection.to);

const presses = new WeakSet<EditorView>();
/** The right press now being handled is on selected words: the table menu stands aside for it. */
export const pressedOnWords = (view: EditorView) => presses.has(view);

/** A press on words the page shows as selected: a split or a section without the focus keeps a selection unseen. */
function onShownWords(view: EditorView, { clientX, clientY }: MouseEvent): boolean {
  const page = view.dom.ownerDocument.getSelection();
  if (!wordsSelected(view.state) || !page || page.isCollapsed || !view.dom.contains(page.anchorNode)) return false;
  const at = posAtPoint(view, clientX, clientY);
  return at !== undefined && at >= view.state.selection.from && at <= view.state.selection.to;
}

export const part: LivePart = {
  order: 0,
  build(ports) {
    /** Opens the menu at a point of the window; false where there is no writer to show it in. */
    const open = (x: number, y: number) => {
      const rect = ports().writerRootRef?.current?.getBoundingClientRect();
      if (rect) ports().setTableMenuAt({ x: x - rect.left, y: y - rect.top });
      return !!rect;
    };
    return Extension.create({
      name: "selectionMenu",
      addProseMirrorPlugins: () => [
        new Plugin({
          props: {
            handleDOMEvents: {
              // Ahead of the editor and the engine: left to themselves, letting go on a footnote mark selects the
              // mark, and letting go of a Control-click drops the selection.
              mousedown(view, event) {
                presses.delete(view);
                const right = event.button === 2 || (event.button === 0 && event.ctrlKey && isMacPlatform());
                if (!right || !onShownWords(view, event)) return false;
                presses.add(view);
                event.preventDefault();
                return true;
              },
              contextmenu(view, event) {
                if (!presses.delete(view) || !open(event.clientX, event.clientY)) return false;
                event.preventDefault();
                view.focus(); // the writer's selection goes back on the page, should the engine have moved it
                return true;
              },
            },
            handleKeyDown(view, event) {
              const asked = event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey);
              if (!asked || !wordsSelected(view.state)) return false;
              const k = reportsUnzoomedRects() ? totalZoom(view.dom) : 1;
              const end = view.coordsAtPos(view.state.selection.to);
              if (!open(end.left * k, end.bottom * k)) return false;
              event.preventDefault();
              return true;
            },
          },
        }),
      ],
    });
  },
};
