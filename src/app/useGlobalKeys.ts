import { useEffect, type MutableRefObject } from "react";
import type { Editor } from "@tiptap/react";
import type { Project } from "../model";
import { clearReplaceAllPending, replaceAllAt, replaceAllPending } from "../editor/find";
import { resolveChord, type ShortcutOverrides } from "../shortcuts/store";
import { getAction, runAction } from "../actions/registry";
import type { AppContext } from "../actions/context";
import { canUndo, lastEditorTransactionAt, lastUndoAt } from "../undo/stack";

// The app's two window-level key handlers. Both effects have no dependency list on purpose: they
// are re-registered after every render, so each handler sees this render's shortcuts, active entry
// and context. `getCtx` is read when a key is pressed, never earlier.
export function useGlobalKeys(input: {
  shortcuts: ShortcutOverrides;
  getCtx: () => AppContext;
  editorRef: MutableRefObject<Editor | null>;
  current: MutableRefObject<Project | null>;
  active: string;
}): void {
  const { shortcuts, getCtx, editorRef, current, active } = input;
  // App-scope keys run through the actions list. Editor-scope keys (focus mode and the like) run
  // from the editor's own key handler, so they are not run twice here.
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const id = resolveChord(event, shortcuts);
      const action = id ? getAction(id) : undefined;
      if (!action || action.where === "editor" || action.fixedChord) return;
      if (runAction(action.id, getCtx())) event.preventDefault();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });
  // Undo alone runs before the editor's own keymap, so a project change (a delete, a ruler move)
  // is undone ahead of an older typing step. It only takes the key while the stack has an entry that
  // is still current; otherwise the editor undoes its own typing as usual.
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const id = resolveChord(event, shortcuts);
      if (id !== "edit.undo") return;
      const editorTarget = event.target instanceof Node && editorRef.current?.view.dom.contains(event.target);
      // Right after Replace all, Cmd+Z in the find bar (a box or a button) takes the replacement back;
      // so does Cmd+Z on the page itself while the bar shows (macOS WebKit does not focus a clicked button).
      const onPage = event.target === document.body || event.target === document.documentElement;
      if (event.target instanceof Element && (event.target.closest(".find-bar") || (onPage && document.querySelector(".find-bar"))) &&
        replaceAllPending(editorRef.current) && lastUndoAt() <= replaceAllAt()) {
        clearReplaceAllPending();
        editorRef.current?.commands.undo();
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      // A text field outside the editor (a toolbar panel's "Page header text") keeps its own undo.
      if (!editorTarget && event.target instanceof Element &&
        event.target.closest('input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"]), textarea, [contenteditable]:not([contenteditable="false"])')) return;
      const layoutTarget = event.target instanceof Element &&
        !!event.target.closest('[role="slider"], [data-toolbar-panel]');
      const stackCanUndo = canUndo(current.current?.id, current.current?.revision);
      const editorCanUndo = !!editorRef.current?.can().undo();
      const editorIsNewer = lastEditorTransactionAt(active) > lastUndoAt();
      // Focus on the page, a sidebar row or a button (after a delete or duplicate from the sidebar) also
      // takes the key while the stack's entry is still current, except behind an open dialog.
      const elsewhere = !editorTarget && !layoutTarget && !(event.target instanceof Element && event.target.closest('[role="dialog"], [role="menu"]'));
      if (!(editorTarget || elsewhere ? stackCanUndo : layoutTarget && (stackCanUndo || (editorCanUndo && editorIsNewer)))) return;
      if (runAction("edit.undo", getCtx())) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  });
}
