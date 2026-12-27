import { describe, expect, it } from "vitest";
import { createExportFixture } from "./export-fixtures";
import { projectMarkdown, projectPlainText } from "./textExport";

describe("RD-1: export.sectionHeadings", () => {
  it("prints no section title in Markdown or plain text, whatever the old switch says", () => {
    const project = createExportFixture();
    const sectionTitles = project.entries.filter((entry) => entry.kind === "section").map((entry) => entry.title);
    expect(sectionTitles.length).toBeGreaterThan(0);
    for (const title of sectionTitles) {
      expect(projectMarkdown(project).split("\n")).not.toContain(`## ${title}`);
      expect(projectPlainText(project)).not.toContain(`${title}\n${"-".repeat(title.length)}`);
    }
  });
});
