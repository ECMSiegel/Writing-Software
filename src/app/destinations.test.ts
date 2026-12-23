import { describe, expect, it } from "vitest";
import { isAside } from "./destinations";

describe("isAside", () => {
  it("is true for the two side panels", () => {
    expect(isAside("fragments")).toBe(true);
    expect(isAside("research")).toBe(true);
  });

  it("is false for the text and the pages", () => {
    for (const d of ["manuscript", "comments", "history", "read"]) expect(isAside(d)).toBe(false);
  });
});
