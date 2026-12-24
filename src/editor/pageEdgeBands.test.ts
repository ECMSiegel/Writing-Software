import { describe, expect, it } from "vitest";
import { pageEdgeBand } from "./pageEdgeBands";
import { defaultPageLayout, paperGeometry } from "./formatting";

const base = paperGeometry(defaultPageLayout);
// Unequal margins, so a band that reads the wrong one is caught.
const geometry = { ...base, margins: { top: 96, right: 80, bottom: 48, left: 112 } };
const second = geometry.height + geometry.gap;

describe("pageEdgeBand", () => {
  it("the top band is the sheet's top margin", () => {
    expect(pageEdgeBand("top", geometry, 0)).toEqual({ top: 0, height: 96, centre: 48 });
  });
  it("the bottom band is the sheet's bottom margin", () => {
    expect(pageEdgeBand("bottom", geometry, 0)).toEqual({
      top: geometry.height - 48,
      height: 48,
      centre: geometry.height - 24,
    });
  });
  it("both move down with sheet 2", () => {
    expect(pageEdgeBand("top", geometry, second)).toEqual({ top: second, height: 96, centre: second + 48 });
    expect(pageEdgeBand("bottom", geometry, second).centre).toBe(second + geometry.height - 24);
  });
});
