import { expect, it } from "vitest";
import { writingTemplates } from "../templates";
import { buildProjectFromTemplate } from "./buildProject";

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

it("starts an APA paper with APA citations", () => {
  const apa = writingTemplates.find((t) => t.id === "apa")!;
  expect(buildProjectFromTemplate("Paper", apa).research?.citationStyle).toBe("apa");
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
