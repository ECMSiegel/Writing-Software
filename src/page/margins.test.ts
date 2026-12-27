import { describe, expect, it } from "vitest";
import {
  equalMargins,
  exportMargins,
  exportMarginsFromScreen,
  formatMargin,
  marginFromUnit,
  marginUnitOf,
  marginsLinked,
  withEdge,
  screenMargins,
} from "./margins";

describe("four-side page margins", () => {
  it("keeps legacy screen and export geometry when no four-side values exist", () => {
    expect(screenMargins({ margin: 96 })).toEqual({
      top: 96,
      right: 96,
      bottom: 96,
      left: 96,
    });
    expect(exportMargins({ marginInches: 1 })).toEqual({
      top: 1,
      right: 1,
      bottom: 1,
      left: 1,
    });
  });

  it("reads independent page and export margins", () => {
    expect(
      screenMargins({
        margin: 96,
        margins: { top: 24, right: 48, bottom: 72, left: 96 },
      }),
    ).toEqual({ top: 24, right: 48, bottom: 72, left: 96 });
    expect(
      exportMargins({
        marginInches: 1,
        margins: { top: 0.5, right: 0.75, bottom: 1.25, left: 2 },
      }),
    ).toEqual({ top: 0.5, right: 0.75, bottom: 1.25, left: 2 });
  });

  it("converts each screen ruler margin to its matching export margin", () => {
    expect(
      exportMarginsFromScreen({ top: 48, right: 72, bottom: 120, left: 192 }),
    ).toEqual({
      top: 0.5,
      right: 0.75,
      bottom: 1.25,
      left: 2,
    });
  });
});

describe("Link margins", () => {
  it("is on when the project has no flag, and a linked edit moves every side", () => {
    expect(marginsLinked({})).toBe(true);
    expect(marginsLinked({ marginsLinked: false })).toBe(false);
    const m = { top: 96, right: 96, bottom: 96, left: 96 };
    expect(equalMargins(m)).toBe(true);
    expect(withEdge(m, "left", 120, true)).toEqual({ top: 120, right: 120, bottom: 120, left: 120 });
    expect(withEdge(m, "left", 120, false)).toEqual({ ...m, left: 120 });
  });
});

// units: margins shown and typed in inches or centimetres; stored in px (screen).
describe("margin units", () => {
  it("reads inches on US paper and centimetres on the A sizes and B5", () => {
    expect((["letter", "legal", "executive"] as const).map(marginUnitOf)).toEqual(["in", "in", "in"]);
    expect((["a4", "a5", "b5"] as const).map(marginUnitOf)).toEqual(["cm", "cm", "cm"]);
  });

  it("writes two decimals with trailing zeros cut", () => {
    expect([formatMargin(96, "in"), formatMargin(96, "cm"), formatMargin(72, "in"), formatMargin(97, "in")]).toEqual(["1 in", "2.54 cm", "0.75 in", "1.01 in"]);
    expect([formatMargin(72, "cm")]).toEqual(["1.91 cm"]);
  });

  it("turns a typed value into px, exact at the ends and the middle", () => {
    expect([marginFromUnit(1, "in"), marginFromUnit(2.54, "cm")]).toEqual([96, 96]);
    expect([marginFromUnit(1.27, "cm"), marginFromUnit(3.81, "cm"), marginFromUnit(5.08, "cm")]).toEqual([48, 144, 192]);
  });

  it("keeps the value within 0.5 to 2 inches", () => {
    expect([marginFromUnit(0.1, "in"), marginFromUnit(9, "in"), marginFromUnit(0.1, "cm"), marginFromUnit(90, "cm")]).toEqual([48, 192, 48, 192]);
  });

  it("does not drift going inches to centimetres and back, at any hundredth of an inch", () => {
    const value = (px: number, unit: "in" | "cm") => Number(formatMargin(px, unit).split(" ")[0]);
    for (let i = 50; i <= 200; i++) {
      const px = marginFromUnit(i / 100, "in");
      const centimetres = marginFromUnit(value(px, "cm"), "cm");
      const back = marginFromUnit(value(centimetres, "in"), "in");
      expect([value(back, "in"), back], `${i / 100} in`).toEqual([i / 100, px]);
    }
  });
});
