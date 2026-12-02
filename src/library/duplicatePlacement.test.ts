import { describe, expect, it } from "vitest";
import { emptyLibrary, type LibraryState } from "./folders";
import { placeDuplicate } from "./duplicatePlacement";

const lib = (over: Partial<LibraryState> = {}): LibraryState => ({ ...emptyLibrary, ...over });
const f = (id: string, parent: string | null = null) => ({ id, name: id, parent });

describe("placeDuplicate", () => {
  it("at the top level, goes right after the original in the saved order and copies the values", () => {
    const l = lib({
      properties: [{ id: "c1", name: "Status", kind: "text" }],
      values: { a: { c1: "Draft" } },
      order: { "items:root": ["p:x", "p:a", "p:y"] },
    });
    const next = placeDuplicate(l, "a", "a2");
    expect(next.order["items:root"]).toEqual(["p:x", "p:a", "p:a2", "p:y"]);
    expect(next.values).toEqual({ a: { c1: "Draft" }, a2: { c1: "Draft" } });
    expect(next.placement["a2"]).toBeUndefined();
    expect(l.order["items:root"]).toEqual(["p:x", "p:a", "p:y"]); // input untouched
  });

  it("inside a folder, files the copy in that folder after the original", () => {
    const l = lib({
      folders: [f("F")],
      placement: { a: "F", b: "F" },
      order: { "items:F": ["f:none", "p:a", "p:b"], "items:root": ["f:F"] },
    });
    const next = placeDuplicate(l, "a", "a2");
    expect(next.placement["a2"]).toBe("F");
    expect(next.order["items:F"]).toEqual(["f:none", "p:a", "p:a2", "p:b"]);
    expect(next.order["items:root"]).toEqual(["f:F"]);
  });

  it("inside a subfolder", () => {
    const l = lib({
      folders: [f("F"), f("S", "F")],
      placement: { a: "S" },
      order: { "items:S": ["p:a"] },
    });
    const next = placeDuplicate(l, "a", "a2");
    expect(next.placement["a2"]).toBe("S");
    expect(next.order["items:S"]).toEqual(["p:a", "p:a2"]);
  });

  it("never pins the copy, even when the original is pinned; pins are unchanged", () => {
    const l = lib({ pins: ["p:a", "f:F"], folders: [f("F")], order: { "items:root": ["p:a"] } });
    const next = placeDuplicate(l, "a", "a2");
    expect(next.pins).toEqual(["p:a", "f:F"]);
    expect(next.order["items:root"]).toEqual(["p:a", "p:a2"]);
  });

  it("with no saved order, saves none (nothing else moves) but still files and copies values", () => {
    const l = lib({
      folders: [f("F")],
      placement: { a: "F" },
      properties: [{ id: "c1", name: "N", kind: "text" }],
      values: { a: { c1: "x" } },
    });
    const next = placeDuplicate(l, "a", "a2");
    expect(next.order).toEqual({});
    expect(next.placement["a2"]).toBe("F");
    expect(next.values?.a2).toEqual({ c1: "x" });
  });

  it("copies unknown property kinds and non-string values as they are, without sharing arrays", () => {
    const tags = ["a", "b"];
    const l = lib({
      properties: [{ id: "c1", name: "N", kind: "rating" }, { id: "c2", name: "T", kind: "tags" }],
      values: { a: { c1: 4, c2: tags, c3: { deep: [1, null] } } },
    });
    const next = placeDuplicate(l, "a", "a2");
    expect(next.values?.a2).toEqual({ c1: 4, c2: ["a", "b"], c3: { deep: [1, null] } });
    expect(next.values?.a2.c2).not.toBe(tags);
    expect(next.properties).toEqual(l.properties);
  });

  it("an original with no values gives the copy none, and the original is untouched", () => {
    const l = lib({ values: { z: { c1: "k" } } });
    const next = placeDuplicate(l, "a", "a2");
    expect(next.values).toEqual({ z: { c1: "k" } });
  });
});
