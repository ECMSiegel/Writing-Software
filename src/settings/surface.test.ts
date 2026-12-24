import { describe, expect, it } from "vitest";
import { currentLineSetting } from "./defs/surface";

describe("current line setting", () => {
  it("is labelled by what it tints, the whole paragraph", () => {
    expect(currentLineSetting.label).toBe("Tint the current paragraph");
  });
});
