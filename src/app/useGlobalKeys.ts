import { useEffect, type MutableRefObject } from "react";
import type { Editor } from "@tiptap/react";
import type { Project } from "../model";
import { parseChord } from "../shortcuts/chords";
import { resolveChord, type ShortcutOverrides } from "../shortcuts/store";
import { getAction, runAction } from "../actions/registry";
import type { AppContext } from "../actions/context";
import { handleUndoRedoKey, refuseStrayHistory } from "../undo/undoKeys";
import { capabilities } from "../web/capabilities";

// The app's two window-level key handlers. Both effects have no dependency list on purpose: they
// are re-registered after every render, so each handler sees this render's shortcuts and context. `getCtx` is read when a key is pressed, never earlier.
export function useGlobalKeys(input: {
  shortcuts: ShortcutOverrides;
  getCtx: () => AppContext;
  editorRef: MutableRefObject<Editor | null>;
  current: MutableRefObject<Project | null>;
}): void {
  const { shortcuts, getCtx, editorRef, current } = input;
  // App-scope keys run through the actions list. Editor-scope keys (focus mode and the like) run
  // from the editor's own key handler, so they are not run twice here.
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const id = resolveChord(event, shortcuts);
      const action = id ? getAction(id) : undefined;
      if (!action || action.where === "editor") return;
      // A fixed key is the menu bar's. Where there is no menu bar, the page takes Settings' key itself.
      if (action.fixedChord && !(action.id === "openSettings" && !capabilities.menuBar())) return;
      if (runAction(action.id, getCtx())) event.preventDefault();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });
  useEffect(() => {
    window.addEventListener("beforeinput", refuseStrayHistory, true);
    return () => window.removeEventListener("beforeinput", refuseStrayHistory, true);
  }, []);
  // Undo and Redo run before the editor's own keymap (the rules live in undoKeys.ts).
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      // The web version: the browser's own print would print the app's window, so ⌘P (Ctrl+P) never reaches it,
      // also where Print cannot run now (over a preview, with no project open).
      if (import.meta.env.VITE_FOLIO_HOME === "web") {
        const { key, meta, ctrl, alt, shift } = parseChord(event);
        // A Hebrew or Russian keyboard has another letter on the P key, and the browser prints all the same.
        const other = event.code === "KeyP" && key > "~";
        if ((key === "p" || other) && (meta || ctrl) && !alt && !shift) {
          event.preventDefault();
          if (other) runAction("file.print", getCtx());
        }
      }
      handleUndoRedoKey(event, {
        getProject: () => current.current,
        getEditor: () => editorRef.current,
        chordOf: (e) => resolveChord(e, shortcuts),
        perform: (id) => (id === "redo" ? getCtx().performRedo("key") : getCtx().performUndo("key")),
      });
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  });
}
