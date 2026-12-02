import { describe, expect, it } from "vitest";
import {
  equalMargins,
  exportMargins,
  exportMarginsFromScreen,
  marginsLinked,
  pageLayoutFromExport,
  withEdge,
  screenMargins,
  updateExportMargins,
  updateScreenMargins,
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

  it("links all sides by default when an edit is made and leaves others alone when unlinked", () => {
    const current = { top: 1, right: 1, bottom: 1, left: 1 };
    expect(equalMargins(current)).toBe(true);
    expect(updateExportMargins(current, "left", 2, true)).toEqual({
      top: 2,
      right: 2,
      bottom: 2,
      left: 2,
    });
    expect(updateExportMargins(current, "left", 2, false)).toEqual({
      top: 1,
      right: 1,
      bottom: 1,
      left: 2,
    });
    expect(
      updateScreenMargins(
        { top: 96, right: 96, bottom: 96, left: 96 },
        "left",
        192,
        false,
      ),
    ).toEqual({ top: 96, right: 96, bottom: 96, left: 192 });
    expect(updateExportMargins(current, "top", 0.1, false).top).toBe(0.5);
  });
});

describe("export settings move the screen margins", () => {
  const layout = { mode: "pages" as const, paper: "letter" as const, margin: 96, zoom: 100, margins: { top: 96, right: 96, bottom: 96, left: 96 } };
  it("copies all four sides in px and keeps the single value as the top margin", () => {
    const next = pageLayoutFromExport(layout, { marginInches: 1, margins: { top: 1, right: 1, bottom: 1, left: 2 } })!;
    expect(next.margins).toEqual({ top: 96, right: 96, bottom: 96, left: 192 });
    expect(next.margin).toBe(96);
  });
  it("leaves a one-value project on its one value", () => {
    const old = { mode: "pages" as const, paper: "letter" as const, margin: 96, zoom: 100 };
    expect(pageLayoutFromExport(old, { marginInches: 1.5 })).toEqual({ ...old, margin: 144 });
  });
});

describe("Link margins", () => {
  it("is on when the project has no flag, and a linked edit moves every side", () => {
    expect(marginsLinked({})).toBe(true);
    expect(marginsLinked({ marginsLinked: false })).toBe(false);
    const m = { top: 96, right: 96, bottom: 96, left: 96 };
    expect(withEdge(m, "left", 120, true)).toEqual({ top: 120, right: 120, bottom: 120, left: 120 });
    expect(withEdge(m, "left", 120, false)).toEqual({ ...m, left: 120 });
  });
});
