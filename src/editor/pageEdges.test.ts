// F8: which sheets take a header or footer edit, and that the field stands where the band says the label does.
import { describe, expect, it } from "vitest";
import { defaultDocumentSettings } from "../research/types";
import { layoutTraits } from "../layoutTraits";
import { defaultPageLayout, paperGeometry } from "./formatting";
import { pageEdgeBand } from "./pageEdgeBands";
import { footerSpot, labelPlace } from "./PageLabels";
import { edgeEditability } from "./PageEdges";

const geometry = paperGeometry(defaultPageLayout);

describe("edgeEditability (F8)", () => {
  const first = { ...defaultDocumentSettings, pageFirstDifferent: true };

  it("is off on page 1 with Different first page on, and on from page 2", () => {
    for (const side of ["header", "footer"] as const) {
      expect(edgeEditability(first, "blank", side, 0)).toBe("first-page-off");
      expect(edgeEditability(first, "blank", side, 1)).toBe("edit");
      expect(edgeEditability({ ...first, pageFirstDifferent: false }, "blank", side, 0)).toBe("edit");
    }
  });

  it("is off on page 1 of a template with a bare title page, whatever the setting", () => {
    const chicago = layoutTraits("chicago");
    expect(chicago.titlePageUnnumbered).toBe(true);
    for (const side of ["header", "footer"] as const) {
      expect(edgeEditability(defaultDocumentSettings, chicago, side, 0)).toBe("first-page-off");
      expect(edgeEditability(defaultDocumentSettings, chicago, side, 1)).toBe("edit");
    }
  });
});

describe("where the field stands (F8)", () => {
  const sheetTop = 2 * (geometry.height + geometry.gap);

  it("is the middle of its margin, the one the labels use", () => {
    for (const at of ["top-left", "top-center", "top-right"] as const)
      expect(labelPlace(at, geometry, sheetTop).top).toBe(pageEdgeBand("top", geometry, sheetTop).centre);
    for (const at of ["bottom-left", "bottom-center", "bottom-right"] as const)
      expect(labelPlace(at, geometry, sheetTop).top).toBe(pageEdgeBand("bottom", geometry, sheetTop).centre);
  });

  it("puts the footer text at the left, or at the right when the number has the left, and gives it 40% beside a number", () => {
    const s = defaultDocumentSettings;
    const spot = (patch: Partial<typeof s>) => footerSpot({ ...s, ...patch }, "blank", 1, geometry);
    expect(spot({ pageNumbers: false })).toEqual({ at: "bottom-left", maxWidth: geometry.contentWidth });
    expect(spot({ pageNumbers: true, pageNumberPosition: "bottom-left" })).toEqual({ at: "bottom-right", maxWidth: geometry.contentWidth * 0.4 });
    expect(spot({ pageNumbers: true, pageNumberPosition: "bottom-right" })).toEqual({ at: "bottom-left", maxWidth: geometry.contentWidth * 0.4 });
    expect(spot({ pageNumbers: true, pageNumberPosition: "top-right" })).toEqual({ at: "bottom-left", maxWidth: geometry.contentWidth });
  });
});
