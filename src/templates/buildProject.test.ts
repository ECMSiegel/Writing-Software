import { expect, it } from "vitest";
import { writingTemplates } from "../templates";
import { newProject, validateProject } from "../model";
import { buildProjectFromTemplate, templateFromProject } from "./buildProject";
import { exportTemplateFile, readTemplateFile } from "./templateFile";

it("centres the Chicago title and four personal details on the first page", () => {
  const chicago = writingTemplates.find((t) => t.id === "chicago")!;
  const first = buildProjectFromTemplate("My paper", chicago).entries[0];
  const lines = ["My paper", "[Your name]", "[Course]", "[Instructor]", "[Date]"];
  expect(first.content.content).toMatchObject(lines.map((text) => ({
    type: "paragraph",
    attrs: { textAlign: "center" },
    content: [{ type: "text", text }],
  })));
  expect(first.text).toContain("My paper");
});

it.each(writingTemplates)("keeps the sections and page margins of $id", (template) => {
  const project = buildProjectFromTemplate("Work", template);
  expect(project.entries.map((e) => e.title)).toEqual(template.sections.map((s) => s.title));
  expect(project.order).toEqual(project.entries.map((e) => e.id));
  expect(project.pageLayout?.margin).toBe(template.settings.marginInches * 96);
  template.sections.forEach((section, index) => {
    if (template.id === "chicago" && index === 0) return;
    expect(project.entries[index].content).toEqual(section.content);
    expect(project.entries[index].content).not.toBe(section.content);
  });
});

// A template saved from an A4 project made Letter projects with equal margins.
it("a template saved from a project keeps its paper and its separate margins, through a file too", () => {
  const margins = { top: 96, right: 96, bottom: 96, left: 144 };
  const inches = { top: 1, right: 1, bottom: 1, left: 1.5 };
  const model = {
    ...newProject("A4"),
    pageLayout: { mode: "continuous" as const, paper: "a4" as const, margin: 96, margins, marginsLinked: false, zoom: 150, lineLength: 70 },
    documentSettings: { marginInches: 1, margins: inches },
  };
  const saved = templateFromProject("Mine", model);
  const file = readTemplateFile(exportTemplateFile(saved));
  if (!file.ok) throw new Error(file.reason);
  for (const template of [saved, file.template]) {
    const made = buildProjectFromTemplate("Next", template);
    // How the model was looked at (its zoom, its view, its line length) stays with it.
    expect(made.pageLayout).toEqual({ mode: "pages", paper: "a4", margin: 96, margins, marginsLinked: false, zoom: 100 });
    expect(made.documentSettings).toMatchObject({ marginInches: 1, margins: inches });
    expect(() => validateProject(made)).not.toThrow();
  }
});

it("a template of 0.7.0 with separate margins shows on the page the margins it prints", () => {
  const { page: _none, ...old } = templateFromProject("Old", { ...newProject("Old"), documentSettings: { marginInches: 1, margins: { top: 1, right: 1.5, bottom: 1, left: 1.5 } } });
  const { pageLayout, documentSettings } = buildProjectFromTemplate("Next", old);
  expect(pageLayout).toMatchObject({ margins: { top: 96, right: 144, bottom: 96, left: 144 }, marginsLinked: false });
  expect(documentSettings!.margins).toEqual({ top: 1, right: 1.5, bottom: 1, left: 1.5 });
});

it("a template saved by 0.7.0, or from a project without a page of its own, opens on Letter as before", () => {
  const { page: _none, ...old } = templateFromProject("Old", newProject("Old"));
  const letter = { mode: "pages", paper: "letter", margin: 96, zoom: 100 };
  expect(buildProjectFromTemplate("Next", old).pageLayout).toEqual(letter);
  expect(buildProjectFromTemplate("Next", templateFromProject("Bare", newProject("Bare"))).pageLayout).toEqual(letter);
});
