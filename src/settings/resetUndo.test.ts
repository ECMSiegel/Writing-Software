import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Undo of "Reset everything" and the backup folder: unset stays unset, and a choice made since is not written over.

const kept = new Map<string, string>();
const storage = {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => void kept.set(k, v),
  removeItem: (k: string) => void kept.delete(k),
} as Storage;

let parts: {
  useReset: typeof import("./ResetBlock").useReset;
  store: typeof import("./store");
  folder: typeof import("./defs/backup").backupFolder;
};

beforeAll(async () => {
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", {
    addEventListener() {}, removeEventListener() {},
    documentElement: { style: { setProperty() {}, removeProperty() {}, getPropertyValue: () => "" }, dataset: {}, setAttribute() {}, removeAttribute() {} },
  });
  await import("./registry");
  parts = {
    useReset: (await import("./ResetBlock")).useReset,
    store: await import("./store"),
    folder: (await import("./defs/backup")).backupFolder,
  };
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => kept.clear());

/** Presses Reset everything and hands back its Undo. */
function reset(): () => void {
  let state!: ReturnType<(typeof parts)["useReset"]>;
  const Probe = () => { state = parts.useReset({ shortcuts: {}, onShortcuts: () => {} }); return null; };
  renderToStaticMarkup(createElement(Probe));
  state.resetEverything();
  return () => state.undo.current!();
}

describe("Undo of Reset everything, the backup folder", () => {
  const stored = () => parts.store.hasStoredSetting(parts.folder);
  const value = () => parts.store.readSetting(parts.folder);
  const choose = (path: string) => parts.store.writeSetting(parts.folder, path);

  it("gives a folder nobody chose back as not chosen, not as turned off", () => {
    reset()();
    expect(stored()).toBe(false);
  });
  it("leaves a folder chosen since the reset", () => {
    const undo = reset();
    choose("/New");
    undo();
    expect(value()).toBe("/New");
  });
  it("leaves backups turned off since the reset", () => {
    choose("/Old");
    const undo = reset();
    choose("");
    undo();
    expect([stored(), value()]).toEqual([true, ""]);
  });
  it("gives back the folder, or the turning off, that the reset took", () => {
    for (const before of ["/Old", ""]) {
      choose(before);
      reset()();
      expect([stored(), value()]).toEqual([true, before]);
    }
  });
});
