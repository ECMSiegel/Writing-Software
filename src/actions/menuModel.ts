import { formatChord, type Chord } from "../shortcuts/chords";
import type { Editor } from "@tiptap/core";
import type { ActionDef, ActionGroup } from "./core";
import { getShortcutOverrides } from "../shortcuts/store";
import type { AppContext } from "./context";

export type MenuItem = {
  id: string;
  label: string;
  accelerator?: string;
  enabled: boolean;
  checked?: boolean;
  separator?: boolean;
  children?: MenuItem[];
};
export type MenuGroup = { title: string; items: MenuItem[] };
export type MenuModel = MenuGroup[];

/** Keep native enabled/checked state current when the editor changes without an App render. */
export function observeMenuEditor(
  editor: Editor,
  refresh: () => void,
): () => void {
  const update = () => refresh();
  editor.on("transaction", update);
  return () => editor.off("transaction", update);
}

const GROUPS: ActionGroup[] = [
  "File",
  "Edit",
  "View",
  "Insert",
  "Format",
  "Go",
  "Window",
  "Help",
];

/** Key names the native menu (muda) can read. Anything else would be dropped silently. */
const NAMED_KEYS = new Set([
  "Enter", "Tab", "Escape", "Backspace", "Delete", "Home", "End", "PageUp", "PageDown",
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
]);

/** The key as muda spells it, or undefined when muda cannot read it (shifted punctuation like "?"). */
function nativeKey(key: string): string | undefined {
  if (key === " ") return "Space";
  if (key.length === 1) return /^[a-zA-Z0-9`\\[\],=\-.';/]$/.test(key) ? key.toUpperCase() : undefined;
  if (NAMED_KEYS.has(key) || /^F([1-9]|1[0-9]|2[0-4])$/.test(key)) return key;
  return undefined;
}

/**
 * Only a chord with Command or Control becomes a menu key, so the menu cannot steal a bare key
 * from a text field or fire it twice.
 */
function accelerator(chord: Chord | undefined): string | undefined {
  if (!chord || !(chord.meta || chord.ctrl)) return undefined;
  const key = nativeKey(chord.key);
  if (!key) return undefined;
  return [
    chord.ctrl && "Ctrl",
    chord.alt && "Alt",
    chord.shift && "Shift",
    chord.meta && "Cmd",
    key,
  ]
    .filter(Boolean)
    .join("+");
}

/** Sends a menu model to the native side only when it differs from the last one sent. */
export function createMenuSender(
  send: (model: MenuModel) => Promise<void> | void,
): (model: MenuModel) => void {
  let last: string | null = null;
  return (model) => {
    const json = JSON.stringify(model);
    if (json === last) return;
    last = json;
    Promise.resolve(send(model)).catch(() => {
      if (last === json) last = null;
    });
  };
}

function item(action: ActionDef, ctx: AppContext): MenuItem {
  const chord = getShortcutOverrides()[action.id] ?? action.defaultChord;
  const key = accelerator(chord);
  const label = action.appMenuLabel ?? action.menuLabel ?? action.label;
  return {
    id: action.id,
    // A shortcut that cannot be a menu key (no Cmd/Ctrl, or a key the menu cannot read) is shown
    // in the label instead, so every shortcut appears one way or the other, never both.
    label: !key && chord ? `${label}  ${formatChord(chord)}` : label,
    ...(key ? { accelerator: key } : {}),
    enabled: action.enabled ? action.enabled(ctx) : true,
    ...(action.checked ? { checked: action.checked(ctx) } : {}),
  };
}

/** The native menu is rebuilt from the same action definitions and current app context. */
export function buildMenuModel(
  actions: ActionDef[],
  ctx: AppContext,
): MenuModel {
  const byGroup = new Map<ActionGroup, MenuItem[]>(
    GROUPS.map((group) => [group, []]),
  );
  for (const action of actions) {
    // Edit roles are supplied by AppKit/Tauri so they continue to work in native text fields.
    if (["edit.undo", "redo", "openSettings"].includes(action.id)) continue;
    // Find lives in Edit in a conventional Mac menu, even though the action belongs to Go.
    if (action.id === "findInProject") {
      byGroup.get("Edit")!.push(item(action, ctx));
      continue;
    }
    byGroup.get(action.group)?.push(item(action, ctx));
  }
  const settings = actions.find((action) => action.id === "openSettings");
  const app: MenuGroup = {
    title: "Personal Word",
    items: [
      { id: "about", label: "About Personal Word", enabled: true },
      { id: "separator.about", label: "", enabled: true, separator: true },
      ...(settings
        ? [
            item(settings, ctx),
            { id: "separator.settings", label: "", enabled: true, separator: true },
          ]
        : []),
      { id: "system.services", label: "Services", enabled: true },
      { id: "separator.services", label: "", enabled: true, separator: true },
      { id: "system.hide", label: "Hide Personal Word", enabled: true },
      { id: "system.hideOthers", label: "Hide Others", enabled: true },
      { id: "system.showAll", label: "Show All", enabled: true },
      { id: "separator.hide", label: "", enabled: true, separator: true },
      {
        id: "quit",
        label: "Quit Personal Word",
        accelerator: "Cmd+Q",
        enabled: true,
      },
    ],
  };
  const groups = GROUPS.map((title) => ({ title, items: byGroup.get(title)! }));
  groups
    .find((group) => group.title === "Edit")!
    .items.unshift(
      { id: "system.undo", label: "Undo", accelerator: "Cmd+Z", enabled: true },
      {
        id: "system.redo",
        label: "Redo",
        accelerator: "Cmd+Shift+Z",
        enabled: true,
      },
      { id: "separator.edit", label: "", enabled: true, separator: true },
      { id: "system.cut", label: "Cut", accelerator: "Cmd+X", enabled: true },
      { id: "system.copy", label: "Copy", accelerator: "Cmd+C", enabled: true },
      {
        id: "system.paste",
        label: "Paste",
        accelerator: "Cmd+V",
        enabled: true,
      },
      {
        id: "system.selectAll",
        label: "Select All",
        accelerator: "Cmd+A",
        enabled: true,
      },
    );
  groups
    .find((group) => group.title === "Window")!
    .items.unshift(
      { id: "system.minimize", label: "Minimize", enabled: true },
      { id: "system.zoom", label: "Zoom", enabled: true },
      { id: "system.closeWindow", label: "Close Window", enabled: true },
      { id: "separator.window", label: "", enabled: true, separator: true },
      { id: "system.fullscreen", label: "Enter Full Screen", enabled: true },
    );
  return [app, ...groups];
}
