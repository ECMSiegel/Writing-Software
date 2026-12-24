import { describe, expect, it } from "vitest";
import { newProject, type Project } from "../model";
import { defaultPageLayout, type PageLayout } from "../editor/formatting";
import { applyLayoutChange, changedLayoutKeys, layoutUndoable } from "./applyLayout";

const own: PageLayout = { ...defaultPageLayout, mode: "pages" };
const project = (): Project => ({ ...newProject("Page"), pageLayout: own, documentSettings: { fontSize: 12 } });

describe("applyLayoutChange", () => {
  it("keeps the export margins untouched when no margin moved, and keeps the very layout object", () => {
    const p = project();
    const next = { ...own, paper: "a4" as const };
    const out = applyLayoutChange(p, next);
    expect(out.pageLayout).toBe(next);
    expect(out.documentSettings).toBe(p.documentSettings);
  });

  it("carries a new margin to the export margins in the same change", () => {
    const out = applyLayoutChange(project(), { ...own, margin: 144 });
    expect(out.documentSettings).toEqual({ fontSize: 12, marginInches: 1.5 });
  });

  it("carries four-side margins when they are given in inches", () => {
    const margins = { top: 120, right: 96, bottom: 96, left: 72 };
    const exported = { top: 1.25, right: 1, bottom: 1, left: 0.75 };
    const out = applyLayoutChange(project(), { ...own, margins }, exported);
    expect(out.documentSettings).toEqual({ fontSize: 12, marginInches: 1.25, margins: exported });
    expect(out.pageLayout?.margins).toEqual(margins);
  });
});

describe("changedLayoutKeys and layoutUndoable", () => {
  it("lists the keys that differ, in the new layout's order, comparing values", () => {
    const margins = { top: 96, right: 96, bottom: 96, left: 96 };
    expect(changedLayoutKeys({ ...own, margins }, { ...own, margins: { ...margins } })).toEqual([]);
    expect(changedLayoutKeys(own, { ...own, paper: "a4", zoom: 120 })).toEqual(["paper", "zoom"]);
  });

  it("is not undoable when only the view changed", () => {
    expect([[], ["mode"], ["zoom"], ["mode", "zoom"]].map(layoutUndoable)).toEqual([false, false, false, false]);
    expect([["paper"], ["mode", "margin"], ["lineLength"]].map(layoutUndoable)).toEqual([true, true, true]);
  });
});
