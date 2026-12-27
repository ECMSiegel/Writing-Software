// A key the writer chose in an earlier version wins over every default key added or moved since: in the app, in the
// Mac menu, in a saved key file and in a saved setup.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { allActions, getAction } from "../actions/registry";
import { exportKeySet, importKeySet } from "../actions/keyset";
import { buildMenuModel } from "../actions/menuModel";
import type { AppContext } from "../actions/context";
import { exportSetup, importSetup, loadSetup } from "../settings/setupFile";
import "../settings/registry";
import { formatChord, type Chord } from "./chords";
import {
  chordFor,
  getShortcutOverrides,
  readShortcuts,
  resolveChord,
  setShortcutOverrides,
  updateShortcutSet,
  type ShortcutOverrides,
} from "./store";

/** The default keys of 0.7.0, the version a writer's saved keys come from. History: never add to it. */
const OLD: Record<string, string> = {
  save: "⌘S", snapshot: "⌥⌘S", exportDocument: "⇧⌘E", newSection: "⇧⌘N", "edit.undo": "⌘Z", redo: "⇧⌘Z",
  keepAsFragment: "⇧⌘X", "edit.find": "⌘F", "edit.findNext": "⌘G", "edit.findPrevious": "⇧⌘G", "edit.replace": "⌥⌘F",
  focusMode: "⇧⌘F", focusToolbar: "⌥⌘T", toggleSidebar: "⌘\\", toggleAppearance: "⇧⌘L", zoomIn: "⌘=", zoomOut: "⌘-",
  insertPageBreak: "⇧↩", bold: "⌘B", italic: "⌘I", underline: "⌘U", strikethrough: "⇧⌘S", bulletList: "⇧⌘8",
  orderedList: "⇧⌘7", blockquote: "⇧⌘B", normalText: "⌥⌘0", heading1: "⌥⌘1", heading2: "⌥⌘2", findInProject: "⌘K",
  commandPalette: "⇧⌘P", openSettings: "⌘,",
};
const later = () => allActions().filter((a) => a.defaultChord && OLD[a.id] !== formatChord(a.defaultChord, true));

/** What 0.8.0 reads from a 0.7.0 writer's storage. */
const stored = (keys: ShortcutOverrides) => readShortcuts({ getItem: () => JSON.stringify(keys) });
const press = (chord: Chord) => ({
  key: chord.key, code: `Key${chord.key.toUpperCase()}`, metaKey: !!chord.meta, shiftKey: !!chord.shift,
  altKey: !!chord.alt, ctrlKey: !!chord.ctrl,
}) as KeyboardEvent;
const menuKeys = () => new Map(
  buildMenuModel(allActions(), { project: null, editor: null, activeEntryId: null, onProjects: true } as unknown as AppContext, [])
    .flatMap((group) => group.items.flatMap((item) => item.children ?? [item]))
    .map((item) => [item.id, item.accelerator]),
);
const file = (shortcuts: ShortcutOverrides) =>
  JSON.stringify({ format: "personal-word-setup", version: 1, settings: {}, shortcuts, looks: [] });
const keyFile = (shortcuts: ShortcutOverrides) => JSON.stringify({ format: "personal-word-keys", version: 1, shortcuts });

beforeEach(() => {
  vi.stubGlobal("navigator", { platform: "MacIntel" });
  setShortcutOverrides({});
});
afterEach(() => {
  setShortcutOverrides({});
  vi.unstubAllGlobals();
});

describe("default keys added or moved since 0.7.0", () => {
  it("are these", () => {
    expect(Object.fromEntries(later().map((a) => [a.id, formatChord(a.defaultChord!, true)]))).toEqual({
      pasteWithoutFormatting: "⇧⌘V",
      keepAsFragment: "⇧⌘M",
      commentOnSelection: "⌥⌘M",
      toggleCommentView: "⌥⇧⌘M",
      strikethrough: "⇧⌘X",
    });
  });

  it.each(later().map((a) => [a.label, a.id]))("%s gives way to a key saved before", (_label, id) => {
    const chord = getAction(id)!.defaultChord!;
    const keys = stored({ focusMode: chord });
    expect(keys).toEqual({ focusMode: chord });
    setShortcutOverrides(keys);
    expect(chordFor(id, keys)).toBeUndefined();
    expect(resolveChord(press(chord), keys)).toBe("focusMode");
    const menu = menuKeys();
    expect(menu.get(id)).toBeUndefined();
    expect(menu.get("focusMode")).toBeDefined();
  });

  it.each(later().map((a) => [a.label, a.id]))("%s: a key file that holds its key loads", (_label, id) => {
    const keys = { focusMode: getAction(id)!.defaultChord! };
    expect(importKeySet(keyFile(keys))).toEqual({ applied: 1, refused: [] });
    expect(JSON.parse(exportKeySet()).shortcuts).toEqual(keys);
  });

  it.each(later().map((a) => [a.label, a.id]))("%s: a setup that holds its key loads, and its Undo works", (_label, id) => {
    const keys = { focusMode: getAction(id)!.defaultChord! };
    setShortcutOverrides(stored(keys));
    const saved = exportSetup();
    const other = loadSetup(file({ focusMode: { key: "g", meta: true, shift: true } }));
    if (!other.ok) throw new Error(other.reason);
    expect(other.undo()).toEqual({ ok: true });
    expect(getShortcutOverrides()).toEqual(keys);
    setShortcutOverrides({});
    expect(importSetup(saved)).toMatchObject({ ok: true });
    expect(getShortcutOverrides()).toEqual(keys);
  });

  it("the Mac menu still shows a new default nobody has taken", () => {
    const menu = menuKeys();
    expect(menu.get("toggleCommentView")).toBe("Alt+Shift+Cmd+M");
    expect(menu.get("pasteWithoutFormatting")).toBe("Shift+Cmd+V");
  });

  // Move to Fragments and Comment on selection give way to a new assignment too.
  it.each(["toggleCommentView", "pasteWithoutFormatting", "strikethrough"])(
    "a new assignment of %s's key is still refused",
    (id) => {
      const write = vi.fn();
      const result = updateShortcutSet({ type: "change", id: "toggleSidebar", chord: getAction(id)!.defaultChord }, {}, write);
      expect(result.refused).toEqual([`toggleSidebar: That shortcut is taken by ${getAction(id)!.label}.`]);
      expect(write).not.toHaveBeenCalled();
    },
  );
});

describe("a setup is checked by the rule a key file is", () => {
  it("loads a key given away before Redo took it (Cmd+Y on the Mac), and its Undo works", () => {
    const keys = { focusMode: { key: "y", meta: true } };
    setShortcutOverrides(stored(keys));
    const saved = exportSetup();
    const other = loadSetup(file({}));
    if (!other.ok) throw new Error(other.reason);
    expect(other.undo()).toEqual({ ok: true });
    expect(getShortcutOverrides()).toEqual(keys);
    expect(importSetup(saved)).toMatchObject({ ok: true });
  });

  it.each([
    ["a key held twice", { focusMode: { key: "g", meta: true, shift: true }, save: { key: "g", meta: true, shift: true } }],
    ["a key that is not one", { focusMode: { key: 7 } as unknown as Chord }],
    ["a bare letter", { focusMode: { key: "g" } }],
    ["an action it does not know", { "no.such.action": { key: "g", meta: true } }],
  ])("still refuses %s", (_name, keys) => {
    const result = importSetup(file(keys));
    expect(result.ok).toBe(false);
    expect(!result.ok && result.reason).toMatch(/^The shortcut for /);
    expect(getShortcutOverrides()).toEqual({});
  });
});

describe("the web version", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("a saved key wins over Print's new key too", async () => {
    vi.stubEnv("VITE_FOLIO_HOME", "web");
    vi.stubGlobal("navigator", { platform: "Win32" });
    vi.resetModules();
    await import("../actions/registry");
    const web = await import("./store");
    const { kept, refused } = web.checkOverrides({ focusMode: { key: "p", meta: true } });
    expect(refused).toEqual([]);
    expect(web.chordFor("file.print", kept)).toBeUndefined();
    expect(web.chordFor("file.print", {})).toEqual({ key: "p", meta: true });
  });
});
