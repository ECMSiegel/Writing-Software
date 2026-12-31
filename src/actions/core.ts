// The one list of things a person can do. Menus, the palette, the shortcuts tab,
// toolbar hints and right-click menus all read it; no label or key is typed elsewhere.
import { formatChord, type Chord } from "../shortcuts/chords";
import { chordFor as storeChordFor, getShortcutOverrides } from "../shortcuts/store";
import type { AppContext } from "./context";
import { dialogsUp } from "../app/dialogUp";
import { editsHeld, noteRefusedEdit } from "../app/saveGate";

export type ActionGroup = "File" | "Edit" | "View" | "Insert" | "Format" | "Go" | "Window" | "Help";
export type ActionTarget = "project" | "folder" | "section" | "fragment" | "header" | "source";
export type PaletteOrigin = { openedFromTextField: boolean; openerConnected: boolean };

export type ActionDef = {
  id: string;
  label: string;
  /** Wording for the palette and menus when it differs, such as "Export..." for an action that opens a dialog. */
  menuLabel?: string;
  /** Wording in the Writing Software (app) menu only; the palette keeps menuLabel ?? label. */
  appMenuLabel?: string;
  group: ActionGroup;
  order?: number;
  /** "app": works anywhere. "editor": needs the open editor. "projects": the Projects page. */
  where: "app" | "editor" | "projects";
  target?: ActionTarget;
  defaultChord?: Chord;
  /** The key is bound elsewhere (the editor library) and cannot be changed here. */
  fixedChord?: boolean;
  /** Its default key gives way to a key the person chose for another action (it then has no key until given one). */
  yieldsKey?: boolean;
  /** A default key added after 0.7.0: it gives way to a key saved on another action, and only to that. Unlike
   *  `yieldsKey`, its key still cannot be given away in Settings. */
  yieldsToSaved?: true;
  /** Not drawn in Settings > Shortcuts (it has no key of its own); a saved key on it still works. */
  hideFromShortcuts?: boolean;
  /** Everyday words that find it in search, beside its label ("margin", "double space"). */
  words?: string[];
  /** Keeps it off the menu bar; the palette still lists it. */
  menuBar?: false;
  /** Actions that directly change the writing are refused while a save or close holds the page. */
  changesWriting?: boolean;
  run: (ctx: AppContext, target?: { id: string }, origin?: PaletteOrigin) => void | Promise<void>;
  enabled?: (ctx: AppContext, target?: { id: string }) => boolean;
  checked?: (ctx: AppContext) => boolean;
};

const actions = new Map<string, ActionDef>();

export function defineAction(def: ActionDef): ActionDef {
  if (actions.has(def.id)) throw new Error(`Action "${def.id}" is defined twice`);
  actions.set(def.id, def);
  return def;
}

export const GROUP_ORDER: ActionGroup[] = ["File", "Edit", "View", "Insert", "Format", "Go", "Window", "Help"];

/** Every action: whole groups in a fixed order, then `order`, then the order they were defined. */
export function allActions(): ActionDef[] {
  return [...actions.values()].sort((a, b) =>
    GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || (a.order ?? 1000) - (b.order ?? 1000));
}

export function getAction(id: string): ActionDef | undefined {
  return actions.get(id);
}

/** What still runs while a dialog covers the page: the rest would change the page, take the keyboard to it, or open
 *  something, out of sight. (Undo is not here: MenuBridge and undoKeys give a dialog's text field its own.) */
const OVER_DIALOG = /^(save|toggleAppearance|openSettings|pasteWithoutFormatting|zoomIn|zoomOut)$|^help\./;
/** Over the PDF preview: Document setup shuts it first, and a zoom would make its pages old. */
const OVER_PREVIEW = /^(save|toggleAppearance|openSettings|pasteWithoutFormatting|documentSetup)$|^(documentSetup|help)\./;
/** An open dialog keeps this action from running; the menu bar shows it greyed. */
export const behindDialog = (id: string, dialogs = dialogsUp()): boolean =>
  dialogs.some((dialog) => !(dialog.matches(".dialog-preview") ? OVER_PREVIEW : OVER_DIALOG).test(id));

/** Runs an action unless it is disabled. Returns true when it ran. */
export function runAction(id: string, ctx: AppContext, target?: { id: string }, origin?: PaletteOrigin): boolean {
  const action = actions.get(id);
  if (!action || behindDialog(id) || (action.enabled && !action.enabled(ctx, target))) return false;
  if (action.changesWriting && editsHeld()) {
    noteRefusedEdit();
    return true;
  }
  // Writing that stands behind a PDF is brought to the front before an action of the editor's works on it.
  if (action.where === "editor") globalThis.window?.dispatchEvent(new Event("personal-word:show-writing"));
  void action.run(ctx, target, origin);
  return true;
}

/** The chord an action has now: the person's own, else its default. */
export function chordFor(id: string): Chord | undefined {
  return storeChordFor(id, getShortcutOverrides());
}

/** Key hint text such as "⇧⌘F", or "" when the action has no key. */
export function hintFor(id: string): string {
  const chord = chordFor(id);
  return chord ? formatChord(chord) : "";
}

/** Actions to append to a right-click menu for this kind of row. */
export function actionsFor(target: ActionTarget): ActionDef[] {
  return allActions().filter((a) => a.target === target);
}

/** "Bold (⌘B)": the label with its key read from the list, for a control's accessible name. */
export function labelWithHint(id: string): string {
  const action = actions.get(id);
  const hint = hintFor(id);
  return action ? (hint ? `${action.label} (${hint})` : action.label) : id;
}

/** The key hint for a control known by its visible label ("Undo", "Focus mode"), or "". */
export function hintForLabel(label: string): string {
  const text = visibleLabel(label);
  const action = [...actions.values()].find((a) => a.label === text);
  return action ? hintFor(action.id) : "";
}

/** The visible label for an aria-label: drops a trailing " (...)" key hint. */
export function visibleLabel(ariaLabel: string): string {
  return ariaLabel.replace(/\s*\([^()]*\)$/, "");
}
