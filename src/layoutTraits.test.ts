import { describe, expect, it } from "vitest";
import { layoutTraits, printsTitleLine, projectLayout } from "./layoutTraits";

describe("layoutTraits", () => {
  it("Chicago has a numbered-from-the-second-page title page and an always-shown list", () => {
    expect(layoutTraits("chicago")).toEqual({ titlePage: true, titlePageUnnumbered: true, listAlwaysShown: true });
  });
  it("any other id, and no id, has all three false", () => {
    const none = { titlePage: false, titlePageUnnumbered: false, listAlwaysShown: false };
    for (const id of ["blank", "", "Chicago", undefined]) expect(layoutTraits(id)).toEqual(none);
    expect(layoutTraits("screenplay")).toEqual({ ...none, screenplay: true, printsProjectTitle: true });
  });
  it("the project's name prints for the screenplay, essay and story templates only, in any citation style", () => {
    const prints = (templateId?: string, title = "A name", research?: { citationStyle?: string }) => printsTitleLine({ templateId, title, research });
    for (const id of ["screenplay", "essay", "story"]) {
      expect(prints(id), id).toBe(true);
      expect(prints(id, "A name", { citationStyle: "apa" }), id).toBe(true);
      expect(prints(id, "  "), id).toBe(false);
    }
    // Your own templates and imports too: a saved template does not record where it came from.
    for (const id of ["blank", "chicago", "apa", "custom-1", "Essay", "", undefined]) expect(prints(id), String(id)).toBe(false);
  });
  it("the apa template has Chicago's three values except that its title page is numbered", () => {
    expect(layoutTraits("apa")).toEqual({ titlePage: true, titlePageUnnumbered: false, listAlwaysShown: true });
  });
  it("returns a fresh object each time", () => {
    const a = layoutTraits("chicago");
    a.titlePage = false;
    expect(layoutTraits("chicago").titlePage).toBe(true);
  });
  it("projectLayout reads the project's template", () => {
    expect(projectLayout({ templateId: "chicago" })).toEqual(layoutTraits("chicago"));
    expect(projectLayout({})).toEqual(layoutTraits(undefined));
  });
  it("without the APA style every result equals the template's own traits", () => {
    for (const templateId of ["chicago", "blank", "apa", undefined]) {
      expect(projectLayout({ templateId })).toEqual(layoutTraits(templateId));
      expect(projectLayout({ templateId, research: {} })).toEqual(layoutTraits(templateId));
      expect(projectLayout({ templateId, research: { citationStyle: "chicago" } })).toEqual(layoutTraits(templateId));
    }
  });
  it("a Chicago-template project in APA numbers its title page 1, always shows the list and takes the APA looks", () => {
    expect(projectLayout({ templateId: "chicago", research: { citationStyle: "apa" } })).toEqual({
      titlePage: true, titlePageUnnumbered: false, listAlwaysShown: true, headingLook: "apa", blockQuote: "body",
    });
  });
  it("a Blank project in APA keeps its first section as body text but takes the rest", () => {
    expect(projectLayout({ templateId: "blank", research: { citationStyle: "apa" } })).toEqual({
      titlePage: false, titlePageUnnumbered: false, listAlwaysShown: true, headingLook: "apa", blockQuote: "body",
    });
    expect(projectLayout({ research: { citationStyle: "apa" } }).titlePage).toBe(false);
  });
  it("the apa template in APA has the same traits as a Chicago-template project in APA", () => {
    expect(projectLayout({ templateId: "apa", research: { citationStyle: "apa" } })).toEqual(
      projectLayout({ templateId: "chicago", research: { citationStyle: "apa" } }),
    );
  });
  it("projectLayout returns a fresh object each time", () => {
    const project = { templateId: "chicago", research: { citationStyle: "apa" } };
    const a = projectLayout(project);
    a.headingLook = "plain";
    expect(projectLayout(project).headingLook).toBe("apa");
  });
});
