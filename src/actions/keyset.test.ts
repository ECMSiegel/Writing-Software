import { afterEach, describe, expect, it, vi } from "vitest";
import { exportKeySet, importKeySet } from "./keyset";
import {
  getShortcutOverrides,
  readShortcuts,
  setShortcutOverrides,
  SHORTCUTS_KEY,
  updateShortcutSet,
} from "../shortcuts/store";

afterEach(() => setShortcutOverrides({}));

describe("shortcut key sets", () => {
  it("round trips the overrides", () => {
    const text = JSON.stringify({
      format: "personal-word-keys",
      version: 1,
      shortcuts: { focusMode: { key: "g", meta: true, shift: true } },
    });
    expect(importKeySet(text)).toEqual({ applied: 1, refused: [] });
    expect(JSON.parse(exportKeySet()).shortcuts).toEqual(
      getShortcutOverrides(),
    );
    expect(getShortcutOverrides().focusMode).toEqual({
      key: "g",
      meta: true,
      shift: true,
    });
  });
  it("refuses a reserved chord without applying any part", () => {
    const result = importKeySet(
      JSON.stringify({
        format: "personal-word-keys",
        version: 1,
        shortcuts: {
          focusMode: { key: "g", meta: true, shift: true },
          save: { key: "c", meta: true },
        },
      }),
    );
    expect(result.applied).toBe(0);
    expect(result.refused.join(" ")).toContain("reserved by macOS");
    expect(getShortcutOverrides()).toEqual({});
  });
  it("refuses duplicate bindings without applying any part", () => {
    const result = importKeySet(
      JSON.stringify({
        format: "personal-word-keys",
        version: 1,
        shortcuts: {
          focusMode: { key: "g", meta: true, shift: true },
          save: { key: "g", meta: true, shift: true },
        },
      }),
    );
    expect(result.applied).toBe(0);
    expect(result.refused.join(" ")).toContain("taken by");
    expect(getShortcutOverrides()).toEqual({});
  });
  it("refuses unsupported format and version", () => {
    expect(
      importKeySet('{"format":"wrong","version":2,"shortcuts":{}}').applied,
    ).toBe(0);
  });
  // T362 third pass: a file must load whenever the same overrides would load from storage.
  const set = (shortcuts: Record<string, unknown>) =>
    JSON.stringify({ format: "personal-word-keys", version: 1, shortcuts });
  const stored = (shortcuts: Record<string, unknown>) =>
    readShortcuts({
      getItem: (k: string) =>
        k === SHORTCUTS_KEY ? JSON.stringify(shortcuts) : null,
    });
  it("loads back a saved set whose override sits on a formatting default (old Focus mode on Shift+Cmd+8)", () => {
    const old = { focusMode: { key: "8", meta: true, shift: true } };
    expect(stored(old)).toEqual(old);
    setShortcutOverrides(old);
    const text = exportKeySet();
    setShortcutOverrides({});
    expect(importKeySet(text)).toEqual({ applied: 1, refused: [] });
    expect(getShortcutOverrides()).toEqual(old);
  });
  it("loads a swap of two keys whatever the order of the entries", () => {
    const swap = {
      save: { key: "f", meta: true, shift: true },
      focusMode: { key: "s", meta: true },
    };
    expect(stored(swap)).toEqual(swap);
    expect(importKeySet(set(swap))).toEqual({ applied: 2, refused: [] });
    expect(getShortcutOverrides()).toEqual(swap);
  });
  it("still refuses a real clash, a malformed chord, fixed actions and target actions, storage unchanged", () => {
    const before = { focusMode: { key: "g", meta: true, shift: true } };
    setShortcutOverrides(before);
    for (const shortcuts of [
      { focusMode: { key: "s", meta: true } },
      { focusMode: { key: 5 } },
      { "edit.undo": { key: "g", meta: true, alt: true } },
      { redo: { key: "g", meta: true, alt: true } },
      { insertPageBreak: { key: "g", meta: true, alt: true } },
      { "section.duplicate": { key: "g", meta: true, alt: true } },
    ]) {
      const result = importKeySet(set(shortcuts));
      expect(result.applied, JSON.stringify(shortcuts)).toBe(0);
      expect(result.refused.length).toBeGreaterThan(0);
      expect(getShortcutOverrides()).toEqual(before);
    }
  });
  it("drops a stored key on an action that needs a right-clicked target", () => {
    expect(
      stored({ "project.duplicate": { key: "d", meta: true, alt: true } }),
    ).toEqual({});
  });
  it("refuses a conflicting per-action reset and round-trips the unchanged key set", () => {
    const before = {
      save: { key: "g", meta: true, shift: true },
      focusMode: { key: "s", meta: true },
    };
    setShortcutOverrides(before);

    const write = vi.fn();
    const reset = updateShortcutSet(
      { type: "reset", id: "save" },
      getShortcutOverrides(),
      write,
    );
    expect(reset).toEqual({
      next: before,
      applied: 0,
      refused: ["focusMode: That shortcut is taken by Save."],
    });
    expect(write).not.toHaveBeenCalled();
    const text = exportKeySet();
    setShortcutOverrides({});

    expect(importKeySet(text)).toEqual({ applied: 2, refused: [] });
    expect(getShortcutOverrides()).toEqual(before);
  });
});
