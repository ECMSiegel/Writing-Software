import { formatChord, type Chord } from "../shortcuts/chords";
import type { Editor } from "@tiptap/core";
import type { ActionDef, ActionGroup } from "./core";
import { chordFor, getShortcutOverrides } from "../shortcuts/store";
import { getAction } from "./registry";
import type { AppContext } from "./context";
import { recentProjects, type RecentProject } from "../app/recent";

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
  // The store's rule, so a key the person saved for another action is never also shown on a
  // default that yields it (Format and Find). Actions not in the registry (tests) keep their own.
  const overrides = getShortcutOverrides();
  const chord = getAction(action.id) === action ? chordFor(action.id, overrides) : overrides[action.id] ?? action.defaultChord;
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

/** Menu id of a recent project row (`recent:<project id>`) and of "Clear Menu". */
export const RECENT_PREFIX = "recent:";
export const RECENT_CLEAR_ID = "recent.clear";

/** File > Open Recent. Rows are dimmed until the app can open a project from a link. */
function openRecent(recent: RecentProject[], ctx: AppContext): MenuItem {
  const canOpen = !!ctx.app?.openProjectLink;
  return {
    id: "recent",
    label: "Open Recent",
    enabled: true,
    children: [
      ...(recent.length
        // The Mac menu library drops one "&" from a title (it reads it as a shortcut marker), so double it.
        ? recent.map((r) => ({ id: RECENT_PREFIX + r.id, label: r.title.replaceAll("&", "&&"), enabled: canOpen }))
        : [{ id: "recent.none", label: "No Recent Projects", enabled: false }]),
      { id: "recent.separator", label: "", enabled: true, separator: true },
      { id: RECENT_CLEAR_ID, label: "Clear Menu", enabled: recent.length > 0 },
    ],
  };
}

const FIND_BAR_ONLY = [
  "edit.findMatchCase", "edit.findWholeWord", "edit.findShowReplace",
  "edit.replaceOne", "edit.replaceAll", "edit.findClose",
];

/** The native menu is rebuilt from the same action definitions and current app context. */
export function buildMenuModel(
  actions: ActionDef[],
  ctx: AppContext,
  recent: RecentProject[] = recentProjects(),
): MenuModel {
  const byGroup = new Map<ActionGroup, MenuItem[]>(
    GROUPS.map((group) => [group, []]),
  );
  for (const action of actions) {
    // Edit roles are supplied by AppKit/Tauri so they continue to work in native text fields.
    if (["edit.undo", "redo", "openSettings"].includes(action.id)) continue;
    // The find bar's own buttons stay off the menu bar (owner, 2026-12-02, decision 33).
    if (FIND_BAR_ONLY.includes(action.id)) continue;
    // Find lives in Edit in a conventional Mac menu, even though the action belongs to Go.
    if (action.id === "findInProject") {
      byGroup.get("Edit")!.push(item(action, ctx));
      continue;
    }
    byGroup.get(action.group)?.push(item(action, ctx));
  }
  const settings = actions.find((action) => action.id === "openSettings");
  const app: MenuGroup = {
    title: "Writing Software",
    items: [
      { id: "about", label: "About Writing Software", enabled: true },
      { id: "separator.about", label: "", enabled: true, separator: true },
      ...(settings
        ? [
            item(settings, ctx),
            { id: "separator.settings", label: "", enabled: true, separator: true },
          ]
        : []),
      { id: "system.services", label: "Services", enabled: true },
      { id: "separator.services", label: "", enabled: true, separator: true },
      { id: "system.hide", label: "Hide Writing Software", enabled: true },
      { id: "system.hideOthers", label: "Hide Others", enabled: true },
      { id: "system.showAll", label: "Show All", enabled: true },
      { id: "separator.hide", label: "", enabled: true, separator: true },
      {
        id: "quit",
        label: "Quit Writing Software",
        accelerator: "Cmd+Q",
        enabled: true,
      },
    ],
  };
  const groups = GROUPS.map((title) => ({ title, items: byGroup.get(title)! }));
  groups
    .find((group) => group.title === "File")!
    .items.unshift(
      openRecent(recent, ctx),
      { id: "separator.recent", label: "", enabled: true, separator: true },
    );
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
