import { describe, expect, it } from "vitest";
import "./registry";
import { allSettings } from "./store";
import { importSetup } from "./setupFile";
import { validateProject } from "../model";
import { documentBlocks } from "../export/document";
import { createExportFixture } from "../export/export-fixtures";

// X6: the "Section headings" switch for exports is gone. A saved key stays in old projects and old setup files: it is
// accepted and ignored, and the exports are the same whichever value it holds.
const file = (settings: Record<string, unknown>) =>
  JSON.stringify({ format: "personal-word-setup", version: 1, settings, shortcuts: {}, looks: [] });

describe("retired Section headings switch", () => {
  it("is no setting any more", () => {
    expect(allSettings().map((d) => d.id)).not.toContain("export.sectionHeadings");
  });

  it("a setup file that names it still loads", () => {
    expect(importSetup(file({ "export.sectionHeadings": false })).ok).toBe(true);
  });

  it("a project that still holds the key validates, and exports the same with it off as with it on", () => {
    const on = createExportFixture();
    on.documentSettings = { ...on.documentSettings, sectionHeadings: true };
    const off = createExportFixture();
    off.documentSettings = { ...off.documentSettings, sectionHeadings: false };
    expect(() => validateProject(off)).not.toThrow();
    expect(documentBlocks(off).blocks).toEqual(documentBlocks(on).blocks);
  });
});
