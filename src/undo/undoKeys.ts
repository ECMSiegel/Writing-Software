import type { Editor } from "@tiptap/react";
import type { Project } from "../model";
import { clearReplaceAllPending, replaceAllAt, replaceAllPending } from "../editor/find";
import { canRedo, canUndo, lastEditorTransactionAt, lastUndoAt } from "./stack";

// What the window-level Undo / Redo key handler needs from the app. Everything is read when a key is
// pressed, never earlier, so the handler always sees this render's project, editor and shortcuts.
export type UndoKeyEnv = {
  getProject: () => Project | null;
  getEditor: () => Editor | null;
  getActiveEntryId: () => string | null;
  chordOf: (event: KeyboardEvent) => string | null;
  run: (id: "edit.undo" | "redo") => boolean;
};

// A text field outside the editor (a toolbar panel's "Page header text") keeps its own undo and redo.
const TEXT_FIELD = 'input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"]), textarea, [contenteditable]:not([contenteditable="false"])';
const LAYOUT_CONTROL = '[role="slider"], [data-toolbar-panel]';
const DIALOG_OR_MENU = '[role="dialog"], [role="menu"]';

function inside(target: EventTarget | null, selector: string): boolean {
  const element = target as { closest?: (selector: string) => unknown } | null;
  return !!element && typeof element.closest === "function" && !!element.closest(selector);
}

// Runs before the editor's own keymap (capture phase), so a project change (a delete, a ruler move)
// is undone ahead of an older typing step, and Shift+Cmd+Z puts a project change back. It only takes
// a key while the project stack can act on it; otherwise the editor undoes or redoes its own typing.
export function handleUndoRedoKey(event: KeyboardEvent, env: UndoKeyEnv): boolean {
  const id = env.chordOf(event);
  if (id !== "edit.undo" && id !== "redo") return false;
  const editor = env.getEditor();
  const project = env.getProject();
  const target = event.target;
  const editorTarget = !!target && !!editor?.view.dom.contains(target as Node);
  const inDialogOrMenu = !editorTarget && inside(target, DIALOG_OR_MENU);
  const inOtherTextField = !editorTarget && inside(target, TEXT_FIELD);
  const take = () => {
    if (!env.run(id)) return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  };

  if (id === "redo") {
    if (inOtherTextField || inDialogOrMenu) return false;
    return canRedo(project?.id, project?.revision) ? take() : false;
  }

  // Right after Replace all, Cmd+Z in the find bar (a box or a button) takes the replacement back;
  // so does Cmd+Z on the page itself while the bar shows (macOS WebKit does not focus a clicked button).
  const onPage = typeof document !== "undefined" && (target === document.body || target === document.documentElement);
  if ((inside(target, ".find-bar") || (onPage && !!document.querySelector(".find-bar"))) &&
    replaceAllPending(editor) && lastUndoAt() <= replaceAllAt()) {
    clearReplaceAllPending();
    editor?.commands.undo();
    event.preventDefault();
    event.stopPropagation();
    return true;
  }
  if (inOtherTextField) return false;
  const layoutTarget = !editorTarget && inside(target, LAYOUT_CONTROL);
  const stackCanUndo = canUndo(project?.id, project?.revision);
  const editorCanUndo = !!editor?.can().undo();
  const editorIsNewer = lastEditorTransactionAt(env.getActiveEntryId()) > lastUndoAt();
  // Focus on the page, a sidebar row or a button (after a delete or duplicate from the sidebar) also
  // takes the key, except behind an open dialog or menu. In the editor itself the editor's own history
  // handles typing, so the key is taken only for a project change.
  const elsewhere = !editorTarget && !layoutTarget && !inDialogOrMenu;
  const wanted = editorTarget
    ? stackCanUndo
    : elsewhere
      // Away from the editor an edit that is newer than the last project change is still undone: a
      // Replace all, with its bar closed, has no project entry of its own.
      ? stackCanUndo || (editorCanUndo && editorIsNewer)
      : layoutTarget && (stackCanUndo || (editorCanUndo && editorIsNewer));
  return wanted ? take() : false;
}
