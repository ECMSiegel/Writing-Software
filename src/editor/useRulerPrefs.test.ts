import { describe, expect, it } from "vitest";
import { rulerAfter } from "./useRulerPrefs";

describe("rulerAfter", () => {
  it("turning the side ruler on while the top ruler is off gives top off, side on", () => {
    expect(rulerAfter({ top: false, side: false }, "side", true)).toEqual({ top: false, side: true });
  });

  it("turning the top ruler on keeps the side ruler as it was (the old top value it followed)", () => {
    expect(rulerAfter({ top: false, side: false }, "top", true)).toEqual({ top: true, side: false });
    expect(rulerAfter({ top: true, side: true }, "top", false)).toEqual({ top: false, side: true });
  });

  it("turning the top ruler off leaves an explicitly shown side ruler on", () => {
    expect(rulerAfter({ top: true, side: true }, "top", false)).toEqual({ top: false, side: true });
  });

  it("always returns both switches as booleans", () => {
    const out = rulerAfter({ top: true, side: false }, "side", false);
    expect(typeof out.top).toBe("boolean");
    expect(typeof out.side).toBe("boolean");
    expect(out).toEqual({ top: true, side: false });
  });

  it("does not change the switches it was given", () => {
    const before = { top: false, side: true };
    rulerAfter(before, "top", true);
    expect(before).toEqual({ top: false, side: true });
  });
});
