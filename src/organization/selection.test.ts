import { describe, expect, it } from "vitest";
import { prune, range, reorderSelection, toggle } from "./selection";

describe("sidebar multi-selection", () => {
  it("toggles ids without changing the order of the remaining selection", () => {
    expect(toggle(["a", "b", "c"], "b")).toEqual(["a", "c"]);
    expect(toggle(["a", "c"], "b")).toEqual(["a", "c", "b"]);
  });

  it("selects an inclusive range in the supplied header order", () => {
    expect(range(["a"], ["a", "b", "c", "d"], "a", "c")).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(range(["d"], ["a", "b", "c", "d"], "d", "b")).toEqual([
      "b",
      "c",
      "d",
    ]);
  });

  it("keeps prior picks from other headers without ranging across them", () => {
    expect(range(["x"], ["a", "b", "c"], "x", "c")).toEqual(["x", "c"]);
    expect(range(["x", "b"], ["a", "b", "c"], "a", "c")).toEqual([
      "x",
      "a",
      "b",
      "c",
    ]);
  });

  it("moves a selected block together and preserves its relative order", () => {
    expect(
      reorderSelection(["a", "b", "c", "d"], ["b", "c"], ["a", "b", "c", "d"], 1, 3),
    ).toEqual(["a", "d", "b", "c"]);
    expect(
      reorderSelection(["a", "b", "c", "d"], ["b", "c"], ["a", "b", "c", "d"], 2, 0),
    ).toEqual(["b", "c", "a", "d"]);
    expect(reorderSelection(["a", "c", "b"], ["a", "b"], ["a", "c"], 0, 1)).toEqual([
      "c",
      "a",
      "b",
    ]);
  });

  it("prunes the selection to the rows on screen", () => {
    expect(prune(["a", "b", "c"], ["a", "c", "d"])).toEqual(["a", "c"]);
    const same = ["a"];
    expect(prune(same, ["a", "b"])).toBe(same);
    expect(prune(["a"], [])).toEqual([]);
  });
});
