import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberLastProject, rememberSeenVersion, writeTabs, writeTemplates } from "./sessionState";

// A full store: everything can still be read, nothing more can be written.
const kept = new Map([["personal-word.tabs", "[]"], ["folio.recovery.a", "unsaved words"]]);
beforeEach(() => vi.stubGlobal("localStorage", {
  getItem: (key: string) => kept.get(key) ?? null,
  setItem: () => { throw new DOMException("The quota has been exceeded.", "QuotaExceededError"); },
  removeItem: (key: string) => kept.delete(key),
}));
afterEach(() => vi.unstubAllGlobals());

describe("a store that cannot be written", () => {
  it("is not thrown out of the app, and nothing is deleted to make room", () => {
    for (const write of [
      () => writeTabs([{ id: "a", title: "A longer title" }]),
      () => writeTemplates([]),
      () => rememberLastProject("a"),
      () => rememberSeenVersion("1.0.0"),
    ]) expect(write).not.toThrow();
    expect([...kept.keys()]).toEqual(["personal-word.tabs", "folio.recovery.a"]);
  });
});
