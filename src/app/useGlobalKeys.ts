import { useEffect, type MutableRefObject } from "react";
import type { Editor } from "@tiptap/react";
import type { Project } from "../model";
import { resolveChord, type ShortcutOverrides } from "../shortcuts/store";
import { getAction, runAction } from "../actions/registry";
import type { AppContext } from "../actions/context";
import { handleUndoRedoKey } from "../undo/undoKeys";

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
  // Undo and Redo run before the editor's own keymap, so a project change (a delete, a ruler move) is
  // undone ahead of an older typing step and Shift+Cmd+Z puts it back (the rules live in undoKeys.ts).
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      handleUndoRedoKey(event, {
        getProject: () => current.current,
        getEditor: () => editorRef.current,
        getActiveEntryId: () => active,
        chordOf: (e) => resolveChord(e, shortcuts),
        run: (id) => runAction(id, getCtx()),
      });
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  });
}
