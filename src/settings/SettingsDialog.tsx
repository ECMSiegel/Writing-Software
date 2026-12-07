import { useLayoutEffect, useRef, type ReactNode } from "react";
import { ModalFrame } from "../app/ProjectDialogs";
import "./settings-dialog.css";

/** The caret in the writing, if there is one: the dialog's own first focus would replace it. */
function writingSelection(): Range | null {
  const selection = window.getSelection();
  const root = document.querySelector(".ProseMirror");
  return selection && selection.rangeCount && root?.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null;
}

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
  return (
    <ModalFrame title="Settings" size="wide" onCancel={onClose}>
      <div className="project-settings settings-dialog-body">{children}</div>
    </ModalFrame>
  );
}
