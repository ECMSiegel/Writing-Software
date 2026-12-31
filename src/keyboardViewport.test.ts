import { describe, expect, it } from "vitest";
import { covered } from "./keyboardViewport";

describe("how much of the page an on-screen keyboard covers", () => {
  it("is what is missing below, in the page's own px", () => {
    expect(covered(820, { height: 420, scale: 1 })).toBe(400);
    expect(covered(1133, { height: 733.4, scale: 1 })).toBe(400);
  });
  it("counts the same while the page is pinched larger, and a pinch alone is none", () => {
    expect(covered(820, { height: 210, scale: 2 })).toBe(400);
    expect(covered(820, { height: 410, scale: 2 })).toBe(0);
  });
  it("is nothing for a floating keyboard, a hardware keyboard's strip or a window without one", () => {
    expect(covered(820, { height: 820, scale: 1 })).toBe(0);
    expect(covered(820, { height: 765, scale: 1 })).toBe(0);
    expect(covered(820, { height: 850, scale: 1 })).toBe(0);
  });
});
