import { useEffect, useRef } from "react";

const TEXT_OR_POPUP = '[role="dialog"], [role="menu"], input, textarea';

/**
 * While `count` rows are picked in the sidebar, Escape anywhere clears the picks (focus in the
 * document, the toolbar, a panel). It steps aside when something already used the key
 * (`defaultPrevented`, as the Find bar's Escape does), inside a dialog or menu, and inside a text field;
 * the editor's contenteditable is not a text field here.
 *
 * Two listeners: a bubble one on `window`, so keys that a control handled arrive with `defaultPrevented`
 * set; and, for the editor only, a capture one on the root element, because ProseMirror calls
 * `preventDefault` on every Escape in the document before the key bubbles up. The capture one sees the key
 * after the Find bar's own capture listener (on `document`) and before ProseMirror.
 */
export function useClearPicksOnEscape(count: number, clear: () => void): void {
  const latest = useRef(clear);
  latest.current = clear;
  const picked = count > 0;
  useEffect(() => {
    if (!picked) return;
    const take = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if ((event.target as Element | null)?.closest?.(TEXT_OR_POPUP)) return;
      latest.current();
    };
    const takeInEditor = (event: KeyboardEvent) => {
      if ((event.target as Element | null)?.closest?.(".ProseMirror")) take(event);
    };
    const root = document.documentElement;
    window.addEventListener("keydown", take);
    root.addEventListener("keydown", takeInEditor, true);
    return () => {
      window.removeEventListener("keydown", take);
      root.removeEventListener("keydown", takeInEditor, true);
    };
  }, [picked]);
}
