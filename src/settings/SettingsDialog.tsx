import { createContext, useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ModalFrame } from "../app/ProjectDialogs";
import "./settings-dialog.css";

/** The caret in the writing, if there is one: the dialog's own first focus would replace it. The editor is the one
 *  holding the selection, not the first in the page: in the scrolling view several sections have a live editor (SC-24). */
function writingSelection(): Range | null {
  const selection = window.getSelection();
  const anchor = selection?.rangeCount ? selection.anchorNode : null;
  const root = (anchor instanceof Element ? anchor : anchor?.parentElement)?.closest(".ProseMirror");
  return selection && root ? selection.getRangeAt(0).cloneRange() : null;
}

/** What the page inside the window gets from it: the element in the header row for the search box, and the way out. */
export const SettingsWindow = createContext<{ header: HTMLElement; close: () => void } | null>(null);

/** Settings, as one wide popover over whatever is on screen (the Projects page or a project). The writing
 *  stays mounted behind it, and its caret is put back when the popover closes. */
export function SettingsDialog({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const caret = useRef<Range | null | undefined>(undefined);
  if (caret.current === undefined) caret.current = writingSelection();
  useLayoutEffect(() => () => {
    const range = caret.current;
    if (!range || !range.startContainer.isConnected) return;
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, []);
  // Made once and put in the header while React attaches the frame, so the search box is there for the frame's
  // first focus. It has no box of its own (display), so the field is sized as the header row's own child.
  // The hidden mark only finds that row. Its ref is made once: a new one on each redraw of the app would append
  // the element again, and moving a focused box drops its focus.
  const [header] = useState(() => {
    const element = document.createElement("div");
    element.style.display = "contents";
    return element;
  });
  const intoHeader = useCallback((mark: HTMLElement | null) => { mark?.parentElement?.append(header); }, [header]);
  return (
    <ModalFrame title="Settings" size="grand" pinned aside={<span hidden ref={intoHeader} />} onCancel={onClose}>
      <SettingsWindow.Provider value={{ header, close: onClose }}>
        <div className="project-settings settings-dialog-body">{children}</div>
      </SettingsWindow.Provider>
    </ModalFrame>
  );
}
