import { describe, expect, it } from "vitest";
import { rank } from "./paletteRecents";

describe("rank", () => {
  it("is the index of the id with the action: prefix removed", () => {
    expect(rank(["a", "b", "c"], "action:b")).toBe(1);
    expect(rank(["a", "b", "c"], "a")).toBe(0);
  });
  it("is 99 when the id is absent", () => expect(rank(["a"], "action:z")).toBe(99));
});
