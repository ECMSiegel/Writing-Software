import { describe, expect, it } from "vitest";
import { documentBlocks } from "./document";
import { createExportFixture } from "./export-fixtures";
import { projectMarkdown, projectPlainText } from "./textExport";

describe("RD-1: export.sectionHeadings", () => {
  it("omits section titles from documentBlocks, Markdown, and plain text when sectionHeadings is false", () => {
    const project = createExportFixture();
    (project.documentSettings as Record<string, unknown>).sectionHeadings = false;
    const sectionTitles = project.entries
      .filter((entry) => entry.kind === "section")
      .map((entry) => entry.title);
    expect(sectionTitles.length).toBeGreaterThan(0);

    const { blocks } = documentBlocks(project);
    for (const title of sectionTitles) {
      expect(
        blocks.some(
          (b) =>
            b.kind === "heading" &&
            b.runs.map((r) => r.text).join("").trim() === title.trim(),
        ),
      ).toBe(false);
    }

    const md = projectMarkdown(project);
    for (const title of sectionTitles) {
      expect(md.split("\n")).not.toContain(`## ${title}`);
    }

    const txt = projectPlainText(project);
    for (const title of sectionTitles) {
      expect(txt).not.toContain(`${title}\n${"-".repeat(title.length)}`);
    }
  });

  it("matches absent vs true across documentBlocks, Markdown, and plain text", () => {
    const absent = createExportFixture();
    const explicitOn = createExportFixture();
    (explicitOn.documentSettings as Record<string, unknown>).sectionHeadings = true;

    expect(documentBlocks(explicitOn).blocks).toEqual(documentBlocks(absent).blocks);
    expect(projectMarkdown(explicitOn)).toBe(projectMarkdown(absent));
    expect(projectPlainText(explicitOn)).toBe(projectPlainText(absent));
  });
});
