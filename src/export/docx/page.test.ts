import { describe, expect, it } from "vitest";
import { newProject } from "../../model";
import { defaultDocumentSettings } from "../../research/types";
import { sectionPage } from "./page";

describe("Word page margins", () => {
  it("keeps the legacy all-sides margin", () => {
    const page = sectionPage(newProject("Legacy"), defaultDocumentSettings);
    expect(page.margin).toEqual({
      top: 1440,
      right: 1440,
      bottom: 1440,
      left: 1440,
    });
  });

  it("exports the four independent margins in twips", () => {
    const settings = {
      ...defaultDocumentSettings,
      margins: { top: 0.5, right: 0.75, bottom: 1.25, left: 2 },
    };
    const page = sectionPage(newProject("Four sides"), settings);
    expect(page.margin).toEqual({
      top: 720,
      right: 1080,
      bottom: 1800,
      left: 2880,
    });
  });

  it("writes the selected Legal paper dimensions", () => {
    const project = newProject("Legal");
    project.pageLayout = { ...project.pageLayout!, paper: "legal" };
    expect(sectionPage(project, defaultDocumentSettings).size).toEqual({
      width: 12_240,
      height: 20_160,
    });
  });
});
