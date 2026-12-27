import { dialogUp } from "../app/dialogUp";
import type { Project } from "../model";
import { redoAvailable, undoAvailable } from "./timeline";

// What the window-level Undo / Redo key handler needs from the app. Everything is read when a key is
// pressed, never earlier, so the handler always sees this render's project and shortcuts.
export type UndoKeyEnv = {
  getProject: () => Project | null;
  chordOf: (event: KeyboardEvent) => string | null;
  /** One press of the project's own undo or redo (`performUndo`, `performRedo`). */
  perform: (id: "edit.undo" | "redo") => void;
};

// A text field outside the editor (a toolbar panel's "Page header text") keeps its own undo and redo.
const TEXT_FIELD = 'input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"]), textarea, [contenteditable]:not([contenteditable="false"])';
const LAYOUT_CONTROL = '[role="slider"], [data-toolbar-panel]';
const DIALOG_OR_MENU = '[role="dialog"], [role="menu"]';

function inside(target: EventTarget | null, selector: string): boolean {
  const element = target as { closest?: (selector: string) => unknown } | null;
  return !!element && typeof element.closest === "function" && !!element.closest(selector);
}

const fieldOf = (el: unknown) => (el as Element | null)?.closest?.(TEXT_FIELD) ?? null;
/** In a text field that is not the writing itself (a picture's caption counts as one): it keeps its own undo and redo. */
export const inTextField = (el: unknown) => fieldOf(el)?.matches(".writing-surface") === false;

// The browser keeps ONE undo list for the whole page. Its newest step may belong to the writing, or to another
// field, and it announces that step there (`beforeinput`, historyUndo or historyRedo) wherever the focus is; the
// editor would then undo its own typing, in the project too. So such a step may only change the field that has the
// focus. While nothing that takes text has it, the writing on the page may answer, as before, but not from behind a
// dialog that covers it.
export function refuseStrayHistory(event: InputEvent): boolean {
  if (event.inputType !== "historyUndo" && event.inputType !== "historyRedo") return false;
  const [focus, target] = [fieldOf(document.activeElement), fieldOf(event.target)];
  if (focus ? focus === target : !dialogUp() && !!target?.isConnected && target.matches(".writing-surface")) return false;
  event.preventDefault();
  event.stopImmediatePropagation();
  return true;
}

// Runs before the editor's own keymap (capture phase), in the text and away from it: one press takes back whatever was
// done last, typing or a change of the project (undo/timeline.ts). A text field, and a dialog or a menu that is no
// toolbar panel, keep the key.
export function handleUndoRedoKey(event: KeyboardEvent, env: UndoKeyEnv): boolean {
  const id = env.chordOf(event);
  if (id !== "edit.undo" && id !== "redo") return false;
  const { target } = event;
  const take = () => {
    env.perform(id);
    event.preventDefault();
    event.stopPropagation();
    return true;
  };
  if (inTextField(target)) return false;
  if (inside(target, DIALOG_OR_MENU) && !inside(target, `.writing-surface, ${LAYOUT_CONTROL}`)) return false;
  if (dialogUp() && !inside(target, '[aria-modal="true"]')) return false; // the page itself, after a press beside a dialog
  const projectId = env.getProject()?.id;
  return (id === "redo" ? redoAvailable(projectId) : undoAvailable(projectId)) && take();
}
