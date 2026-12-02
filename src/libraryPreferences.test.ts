import { describe, expect, it } from "vitest";
import {
  LIBRARY_COLUMNS,
  LIBRARY_FALLBACK_SORTS,
  LIBRARY_KEY,
  LIBRARY_SORTS,
  type LibraryPreferences,
  liveView,
  readLibraryPreferences,
  writeLibraryPreferences,
} from "./libraryPreferences";

const store = (value: string | null) => ({ getItem: () => value });
const defaults = {
  sort: "edited",
  fallbackSort: "edited",
  reverse: false,
  foldersFirst: true,
  columns: ["edited", "words", "sections", "added"],
  columnWidths: {},
  dateStyle: "exact",
  filters: {},
};

describe("library preferences", () => {
  it("uses the historical key", () => {
    expect(LIBRARY_KEY).toBe("folio.workspace.library");
  });
  it("lists the sorts and columns", () => {
    expect([...LIBRARY_SORTS]).toEqual(["name", "added", "edited", "words", "sections", "custom"]);
    expect([...LIBRARY_FALLBACK_SORTS]).toEqual(["name", "added", "edited", "words", "sections"]);
    expect([...LIBRARY_COLUMNS]).toEqual(["edited", "words", "sections", "added"]);
  });
  it("defaults to last edited / newest first / folders on top / all columns", () => {
    expect(readLibraryPreferences(store(null))).toEqual(defaults);
  });
  it("reads saved values", () => {
    const raw = JSON.stringify({ sort: "words", reverse: true, foldersFirst: false, columns: ["words", "edited"] });
    expect(readLibraryPreferences(store(raw))).toEqual({
      ...defaults, sort: "words", reverse: true, foldersFirst: false, columns: ["words", "edited"],
    });
  });
  it("ignores a saved view and never returns one", () => {
    const raw = JSON.stringify({ sort: "name", view: "cards" });
    const read = readLibraryPreferences(store(raw));
    expect(read).toEqual({ ...defaults, sort: "name" });
    expect("view" in read).toBe(false);
  });
  it("reads a saved Custom sort and the sort it falls back to", () => {
    const raw = JSON.stringify({ sort: "custom", fallbackSort: "added", reverse: false });
    expect(readLibraryPreferences(store(raw))).toEqual({ ...defaults, sort: "custom", fallbackSort: "added" });
  });
  it("reads property sorts without treating them as built-in fallback sorts", () => {
    const raw = JSON.stringify({ sort: "prop:status", fallbackSort: "name" });
    expect(readLibraryPreferences(store(raw))).toEqual({ ...defaults, sort: "prop:status", fallbackSort: "name" });
  });
  it("falls back per field for bad values", () => {
    const raw = JSON.stringify({ sort: "size", reverse: "yes", foldersFirst: 1, columns: "words" });
    expect(readLibraryPreferences(store(raw))).toEqual(defaults);
  });
  it("keeps only known, distinct columns, and allows none", () => {
    const raw = JSON.stringify({ columns: ["words", "bogus", "words", "added"] });
    expect(readLibraryPreferences(store(raw)).columns).toEqual(["words", "added"]);
    expect(readLibraryPreferences(store(JSON.stringify({ columns: [] }))).columns).toEqual([]);
  });
  it("treats Custom as no fallback sort", () => {
    const raw = JSON.stringify({ sort: "name", fallbackSort: "custom", reverse: false });
    expect(readLibraryPreferences(store(raw))).toEqual({ ...defaults, sort: "name" });
  });
  it("survives unparseable, non-object and throwing storage", () => {
    expect(readLibraryPreferences(store("{nope"))).toEqual(defaults);
    expect(readLibraryPreferences(store("5"))).toEqual(defaults);
    expect(readLibraryPreferences(store("null"))).toEqual(defaults);
    expect(readLibraryPreferences({ getItem: () => { throw new Error("blocked"); } })).toEqual(defaults);
  });
  it("writes JSON under the key and swallows storage errors", () => {
    const prefs = { sort: "added", fallbackSort: "edited", reverse: true, foldersFirst: false, columns: ["words"], columnWidths: {}, dateStyle: "exact", filters: {} } as const;
    // The three newer fields equal their defaults, so they are not written (preferences saved before they existed stay byte-identical).
    const { columnWidths: _w, dateStyle: _d, filters: _f, ...written } = prefs;
    let wrote: [string, string] | null = null;
    writeLibraryPreferences({ setItem: (k, v) => { wrote = [k, v]; } }, { ...prefs, columns: [...prefs.columns] });
    expect(wrote).toEqual([LIBRARY_KEY, JSON.stringify(written)]);
    expect(() => writeLibraryPreferences({ setItem: () => { throw new Error("full"); } }, { ...defaults } as never)).not.toThrow();
  });
  it("reads a file written before the new fields as today, with defaults for the rest", () => {
    const old = JSON.stringify({ sort: "words", fallbackSort: "name", reverse: true, foldersFirst: false, columns: ["words", "edited"] });
    expect(readLibraryPreferences(store(old))).toEqual({
      sort: "words", fallbackSort: "name", reverse: true, foldersFirst: false, columns: ["words", "edited"],
      columnWidths: {}, dateStyle: "exact", filters: {},
    });
  });
  it("keeps property columns in saved order", () => {
    const saved = JSON.stringify({ columns: ["prop:s", "words", "prop:s", "prop:", "bogus", "edited"] });
    expect(readLibraryPreferences(store(saved)).columns).toEqual(["prop:s", "words", "edited"]);
  });
  it("reads widths, date style and filters, dropping bad entries one by one", () => {
    const saved = JSON.stringify({
      columnWidths: { words: 90, edited: "wide", added: -4, "prop:s": 120.5, nan: null },
      dateStyle: "relative",
      filters: { "prop:s": "dra", x: 3 },
    });
    const got = readLibraryPreferences(store(saved));
    expect(got.columnWidths).toEqual({ words: 90, "prop:s": 120.5 });
    expect(got.dateStyle).toBe("relative");
    expect(got.filters).toEqual({ "prop:s": "dra" });
    expect(readLibraryPreferences(store(JSON.stringify({ dateStyle: "weird", columnWidths: [1], filters: "x" })))).toMatchObject({
      dateStyle: "exact", columnWidths: {}, filters: {},
    });
  });
  it("writes the new fields and reads them back", () => {
    let text = "";
    const prefs = { ...readLibraryPreferences(store(null)), columnWidths: { words: 80 }, dateStyle: "relative" as const, filters: { "prop:s": "a" } };
    writeLibraryPreferences({ setItem: (_k: string, v: string) => { text = v; } }, prefs);
    expect(readLibraryPreferences(store(text))).toEqual(prefs);
  });
  it("does not write the new fields while they equal their defaults", () => {
    const old = { sort: "words", fallbackSort: "name", reverse: true, foldersFirst: false, columns: ["words", "edited"] };
    let text = "";
    const keep = (_k: string, v: string) => { text = v; };
    writeLibraryPreferences({ setItem: keep }, readLibraryPreferences(store(JSON.stringify(old))));
    expect(text).toBe(JSON.stringify(old));
    expect(Object.keys(JSON.parse(text))).not.toContain("columnWidths");
  });
  it.each([
    ["columnWidths", { words: 80 }],
    ["dateStyle", "relative"],
    ["filters", { "prop:s": "a" }],
  ])("writes %s once it differs from its default and reads it back", (field, value) => {
    let text = "";
    const prefs = { ...readLibraryPreferences(store(null)), [field]: value } as LibraryPreferences;
    writeLibraryPreferences({ setItem: (_k: string, v: string) => { text = v; } }, prefs);
    expect(JSON.parse(text)[field]).toEqual(value);
    expect(readLibraryPreferences(store(text))).toEqual(prefs);
  });
});

describe("liveView", () => {
  const saved = (over: Partial<LibraryPreferences>): LibraryPreferences => ({ ...readLibraryPreferences(store(null)), ...over });
  const prefs = saved({
    sort: "prop:gone",
    fallbackSort: "words",
    columns: ["edited", "prop:gone", "prop:here", "added"],
    filters: { "prop:gone": "x", "prop:here": "y", words: "3" },
  });

  it("drops property columns, filters and a sort whose column no longer exists", () => {
    const view = liveView(prefs, ["here"], true);
    expect(view.columns).toEqual(["edited", "prop:here", "added"]);
    expect(view.filters).toEqual({ "prop:here": "y", words: "3" });
    expect(view.sort).toBe("words");
  });

  it("ignores every property filter until the library has been read", () => {
    const view = liveView(prefs, [], false);
    expect(view.filters).toEqual({ words: "3" });
    expect(view.columns).toEqual(["edited", "added"]);
  });

  it("does not change the saved preferences", () => {
    const copy = JSON.stringify(prefs);
    liveView(prefs, [], true);
    expect(JSON.stringify(prefs)).toBe(copy);
  });

  it("returns the same object when nothing is stale", () => {
    const fine = saved({ columns: ["edited"], filters: { words: "1" }, sort: "name" });
    expect(liveView(fine, [], true)).toBe(fine);
  });
});
