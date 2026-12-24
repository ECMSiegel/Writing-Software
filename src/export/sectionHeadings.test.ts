import { describe, expect, it } from "vitest";
import { documentBlocks } from "./document";
import { createExportFixture } from "./export-fixtures";
import { projectMarkdown, projectPlainText } from "./textExport";

// The page never shows the sidebar's section names, so the shared model never prints them and ignores the old key.
describe("section names in the shared model", () => {
  for (const sectionHeadings of [true, false, undefined])
    it(`are never printed (the old switch ${sectionHeadings})`, () => {
      const project = createExportFixture();
      const { blocks } = documentBlocks(project);
      project.documentSettings = { ...project.documentSettings, sectionHeadings };
      expect(documentBlocks(project).blocks).toEqual(blocks);
      expect(blocks.map((b) => b.runs.map((r) => r.text).join(""))).not.toContain(project.entries[0].title);
    });
});

describe("RD-1: export.sectionHeadings", () => {
  it("prints no section title in Markdown or plain text, whatever the old switch says", () => {
    for (const sectionHeadings of [true, false, undefined]) {
      const project = createExportFixture();
      (project.documentSettings as Record<string, unknown>).sectionHeadings = sectionHeadings;
      const sectionTitles = project.entries.filter((entry) => entry.kind === "section").map((entry) => entry.title);
      expect(sectionTitles.length).toBeGreaterThan(0);
      for (const title of sectionTitles) {
        expect(projectMarkdown(project).split("\n")).not.toContain(`## ${title}`);
        expect(projectPlainText(project)).not.toContain(`${title}\n${"-".repeat(title.length)}`);
      }
    }
  });

  it("matches absent vs true across Markdown and plain text", () => {
    const absent = createExportFixture();
    const explicitOn = createExportFixture();
    (explicitOn.documentSettings as Record<string, unknown>).sectionHeadings = true;

    expect(projectMarkdown(explicitOn)).toBe(projectMarkdown(absent));
    expect(projectPlainText(explicitOn)).toBe(projectPlainText(absent));
  });
});
