import { describe, expect, it } from "vitest";
import { layoutTraits, projectLayout } from "./layoutTraits";

describe("layoutTraits", () => {
  it("Chicago has a numbered-from-the-second-page title page and an always-shown list", () => {
    expect(layoutTraits("chicago")).toEqual({ titlePage: true, titlePageUnnumbered: true, listAlwaysShown: true });
  });
  it("any other id, and no id, has all three false", () => {
    const none = { titlePage: false, titlePageUnnumbered: false, listAlwaysShown: false };
    for (const id of ["blank", "apa", "", "Chicago", undefined]) expect(layoutTraits(id)).toEqual(none);
  });
  it("returns a fresh object each time", () => {
    const a = layoutTraits("chicago");
    a.titlePage = false;
    expect(layoutTraits("chicago").titlePage).toBe(true);
  });
  it("projectLayout reads the project's template", () => {
    expect(projectLayout({ templateId: "chicago" })).toEqual(layoutTraits("chicago"));
    expect(projectLayout({ templateId: "blank", research: { citationStyle: "apa" } })).toEqual(layoutTraits("blank"));
    expect(projectLayout({})).toEqual(layoutTraits(undefined));
  });
});
