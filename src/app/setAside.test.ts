import { describe, expect, it } from "vitest";
import { markSetAside, takeSetAside } from "./setAside";

describe("set-aside marks", () => {
  it("is true once for a marked id, then forgets it", () => {
    markSetAside("p1");
    expect(takeSetAside("p1")).toBe(true);
    expect(takeSetAside("p1")).toBe(false);
  });
  it("is false for an id that was never marked, and marks are per id", () => {
    markSetAside("a");
    expect(takeSetAside("b")).toBe(false);
    expect(takeSetAside("a")).toBe(true);
  });
});
