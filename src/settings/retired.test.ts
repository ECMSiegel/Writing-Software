import { beforeEach, describe, expect, it } from "vitest";
import "./registry";
import { allSettings, readSetting, useStorage, writeSetting } from "./store";
import { exportSetup, importSetup } from "./setupFile";
import { launch } from "./defs/launch";
import { backupFolder } from "./defs/backup";
import { retiredActions, retiredSettings } from "./retired";
import { checkOverrides, getShortcutOverrides, setShortcutOverrides } from "../shortcuts/store";

function fakeStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (k: string) => data.get(k) ?? null,
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const file = (settings: Record<string, unknown>, shortcuts: Record<string, unknown> = {}) =>
  JSON.stringify({ format: "personal-word-setup", version: 1, settings, shortcuts, looks: [] });

beforeEach(() => {
  useStorage(fakeStorage());
  setShortcutOverrides({});
});

describe("retired ids", () => {
  it("lists the settings and actions that load quietly and do nothing", () => {
    expect(Object.keys(retiredSettings).sort()).toEqual([
      "export.sectionHeadings",
      "page.screenTypeface",
      "read.sectionHeadings",
      "reader.main",
      "toolbar.mode",
      "typing.smart",
    ]);
    expect([...retiredActions].sort()).toEqual(["go:comments", "go:read"]);
  });

  it("drops a retired keys entry without refusing the file, and keeps the rest", () => {
    const chord = { key: "g", meta: true, shift: true };
    const { kept, refused } = checkOverrides({ "go:gone": chord, focusMode: chord }, new Set(["go:gone"]));
    expect(refused).toEqual([]);
    expect(kept).toEqual({ focusMode: chord });
  });

  // The "still live" tests put a live id on the list, so they hold after the listed settings and actions are removed.
  it("a retired id that a live action still has goes through the live action", () => {
    const chord = { key: "r", meta: true, shift: true };
    const { kept, refused } = checkOverrides({ focusMode: chord }, new Set(["focusMode"]));
    expect(refused).toEqual([]);
    expect(kept).toEqual({ focusMode: chord });
  });

  it("a retired setting with a live definition goes through the live definition and reports its error", () => {
    retiredSettings[launch.id] = () => true;
    try {
      expect(importSetup(file({ [launch.id]: "nope" }))).toEqual({
        ok: false,
        reason: `The value for ${launch.label} (${launch.id}) is not usable.`,
      });
    } finally {
      delete retiredSettings[launch.id];
    }
  });

  it("keeps backup.folder on this Mac: a setup file neither carries it nor changes it", () => {
    expect(importSetup(file({ "backup.folder": "/Old Place" }))).toEqual({ ok: true, applied: 0 });
    writeSetting(backupFolder, "/Old Place");
    expect(exportSetup()).not.toContain("/Old Place");
    expect(importSetup(file({ "backup.folder": "/Elsewhere" }))).toEqual({ ok: true, applied: 0 });
    expect(readSetting(backupFolder)).toBe("/Old Place");
  });

  it("refuses an invented setting name that only looks like a built-in one", () => {
    expect(importSetup(file({ constructor: 1 })).ok).toBe(false);
  });

  it.each([["export.sectionHeadings", true], ["page.screenTypeface", "Georgia"]])(
    "refuses %s in a setup file while it is a live project setting, and drops it once it is gone",
    (id, value) => {
      const live = allSettings().some((d) => d.id === id);
      expect(importSetup(file({ [id]: value }))).toEqual(
        live
          ? { ok: false, reason: `The setup file names a setting this version does not have (${id}).` }
          : { ok: true, applied: 0 },
      );
    },
  );

  it("loads a setup file with a key on a retired action: the rest loads, and a live action on the same key keeps it", () => {
    const chord = { key: "g", meta: true, shift: true };
    const text = file({ "general.launch": "tabs" }, { "go:gone": chord, focusMode: chord });
    expect(importSetup(text, new Set(["go:gone"]))).toEqual({ ok: true, applied: 2 });
    expect(getShortcutOverrides()).toEqual({ focusMode: chord });
    expect(readSetting(launch)).toBe("tabs");
  });

  it("a setup file's key on a listed action that is still live is applied, and an unknown action is still refused", () => {
    const chord = { key: "g", meta: true, shift: true };
    expect(importSetup(file({}, { focusMode: chord }), new Set(["focusMode"]))).toEqual({ ok: true, applied: 1 });
    expect(getShortcutOverrides()).toEqual({ focusMode: chord });
    expect(importSetup(file({}, { "go:gone": chord }))).toEqual({
      ok: false,
      reason: "The shortcut for go:gone is not supported.",
    });
  });
});
