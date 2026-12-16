import { describe, expect, it } from "vitest";
import { currentLineSetting, lineLength } from "./defs/surface";
import { defaultPageLayout } from "../editor/formatting";

describe("line length setting", () => {
  it("stores a pick on a project with no page layout", () => {
    const project = lineLength.project!.set({ id: "p" } as never, "50") as { pageLayout?: { lineLength?: number; mode: string; margin: number } };
    expect(project.pageLayout?.lineLength).toBe(50);
    expect(project.pageLayout?.mode).toBe("pages");
    expect(project.pageLayout?.margin).toBe(defaultPageLayout.margin);
  });

  it("reads a stored value outside 50-110 (a 640 px width from before) as As today", () => {
    expect(lineLength.project!.get({ pageLayout: { ...defaultPageLayout, lineLength: 640 } } as never)).toBe("today");
  });
});

describe("current line setting", () => {
  it("is labelled by what it tints, the whole paragraph", () => {
    expect(currentLineSetting.label).toBe("Tint the current paragraph");
  });
});
