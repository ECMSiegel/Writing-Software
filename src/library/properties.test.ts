import { describe, expect, it } from "vitest";
import { emptyLibrary, parseLibrary, type LibraryState } from "./folders";
import {
  addProperty,
  removeProperty,
  renameProperty,
  setValue,
  valueOf,
} from "./properties";

const lib = (over: Partial<LibraryState> = {}): LibraryState => ({
  ...emptyLibrary,
  ...over,
});

describe("library file without properties", () => {
  it("parses and serialises to identical JSON", () => {
    const raw = {
      version: 1,
      folders: [
        {
          id: "a",
          name: "A",
          parent: null,
          colour: "#123456",
          collapsed: true,
        },
      ],
      placement: { p1: "a" },
      order: { root: ["p2"], "items:root": ["f:a", "p:p2"] },
      pins: ["f:a"],
    };
    expect(JSON.stringify(parseLibrary(JSON.parse(JSON.stringify(raw))))).toBe(
      JSON.stringify(raw),
    );
    const bare = { version: 1, folders: [], placement: {}, order: {} };
    expect(JSON.stringify(parseLibrary(bare))).toBe(JSON.stringify(bare));
  });
});

describe("parseLibrary properties and values", () => {
  it("keeps good definitions and values, drops bad ones one by one", () => {
    const state = parseLibrary({
      version: 1,
      folders: [],
      placement: {},
      order: {},
      properties: [
        {
          id: "s",
          name: "Status",
          kind: "choice",
          options: ["Draft", "Done", 3],
        },
        { id: "s", name: "Duplicate id", kind: "text" },
        { id: "x", name: "Bad kind", kind: "number" },
        { id: "", name: "No id", kind: "text" },
        "junk",
        { id: "t", name: "Tags", kind: "tags" },
      ],
      values: {
        p1: { s: "Draft", t: ["a", "b"], bad: 5, t2: ["a", 2] },
        p2: "nope",
        gone: { s: "Done" },
      },
    });
    expect(state.properties).toEqual([
      { id: "s", name: "Status", kind: "choice", options: ["Draft", "Done"] },
      { id: "x", name: "Bad kind", kind: "number" },
      { id: "t", name: "Tags", kind: "tags" },
    ]);
    // Values of projects not in the library (maybe in the Trash) are kept.
    expect(state.values).toEqual({
      p1: { s: "Draft", t: ["a", "b"], bad: 5, t2: ["a", 2] },
      gone: { s: "Done" },
    });
  });
  it("preserves unknown property kinds and non-string values through unrelated edits", () => {
    const raw = {
      version: 1,
      folders: [],
      placement: {},
      order: {},
      properties: [
        {
          id: "future",
          name: "Future field",
          kind: "rating-v2",
          scale: { min: 0, max: 5 },
        },
        { id: "notes", name: "Notes", kind: "text" },
      ],
      values: {
        p1: { future: 4, notes: "keep me" },
        p2: { future: { score: 5, labels: ["new", "schema"] } },
      },
    };
    const parsed = parseLibrary(raw);
    const future = addProperty(parsed, {
      id: "extra",
      name: "Extra",
      kind: "text",
    });
    const reparsed = parseLibrary(JSON.parse(JSON.stringify(future)));
    expect(reparsed.properties?.find((p) => p.id === "future")).toEqual(
      raw.properties[0],
    );
    expect(reparsed.values).toEqual(raw.values);
  });
  it("round-trips through JSON and survives copies by other operations", () => {
    let state = addProperty(lib(), { id: "n", name: "Notes", kind: "text" });
    state = setValue(state, "p1", "n", "hi");
    const again = parseLibrary(JSON.parse(JSON.stringify(state)));
    expect(again).toEqual(state);
  });
});

describe("property functions", () => {
  it("adds, ignoring a repeated id or a blank name", () => {
    let state = addProperty(lib(), { id: "n", name: " Notes ", kind: "text" });
    expect(state.properties).toEqual([
      { id: "n", name: "Notes", kind: "text" },
    ]);
    expect(addProperty(state, { id: "n", name: "Other", kind: "text" })).toBe(
      state,
    );
    expect(addProperty(state, { id: "m", name: "  ", kind: "text" })).toBe(
      state,
    );
  });
  it("renames", () => {
    const state = addProperty(lib(), { id: "n", name: "Notes", kind: "text" });
    expect(renameProperty(state, "n", "Memo").properties![0].name).toBe("Memo");
    expect(renameProperty(state, "n", " ")).toBe(state);
    expect(renameProperty(state, "zz", "x")).toBe(state);
  });
  it("sets, reads and clears values", () => {
    let state = addProperty(lib(), { id: "t", name: "Tags", kind: "tags" });
    state = setValue(state, "p1", "t", ["a", "b"]);
    expect(valueOf(state, "p1", "t")).toEqual(["a", "b"]);
    expect(valueOf(state, "p2", "t")).toBeUndefined();
    state = setValue(state, "p1", "t", undefined);
    expect(valueOf(state, "p1", "t")).toBeUndefined();
    expect(state.values).toBeUndefined();
  });
  it("ignores values for a property that does not exist", () => {
    const state = lib();
    expect(setValue(state, "p1", "nope", "x")).toBe(state);
  });
  it("removing a property drops its values everywhere and nothing else", () => {
    let state = addProperty(lib(), { id: "a", name: "A", kind: "text" });
    state = addProperty(state, { id: "b", name: "B", kind: "text" });
    state = setValue(state, "p1", "a", "1");
    state = setValue(state, "p1", "b", "2");
    state = setValue(state, "p2", "a", "3");
    state = removeProperty(state, "a");
    expect(state.properties!.map((p) => p.id)).toEqual(["b"]);
    expect(state.values).toEqual({ p1: { b: "2" } });
    state = removeProperty(state, "b");
    expect(state.properties).toBeUndefined();
    expect(state.values).toBeUndefined();
  });
  it("does not change the state it was given", () => {
    const before = addProperty(lib(), { id: "a", name: "A", kind: "text" });
    const snapshot = JSON.stringify(before);
    setValue(before, "p1", "a", "x");
    renameProperty(before, "a", "B");
    removeProperty(before, "a");
    expect(JSON.stringify(before)).toBe(snapshot);
  });
});
