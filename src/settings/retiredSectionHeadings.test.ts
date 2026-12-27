import { describe, expect, it } from "vitest";
import "./registry";
import { validateProject } from "../model";
import { documentBlocks } from "../export/document";
import { createExportFixture } from "../export/export-fixtures";

// X6: the "Section headings" switch for exports is gone. A saved key stays in old projects and old setup files: it is
// accepted and ignored, and the exports are the same whichever value it holds.
describe("retired Section headings switch", () => {
  it("a project that still holds the key validates, and exports the same with it off as with it on", () => {
    const on = createExportFixture();
    on.documentSettings = { ...on.documentSettings, sectionHeadings: true };
    const off = createExportFixture();
    off.documentSettings = { ...off.documentSettings, sectionHeadings: false };
    expect(() => validateProject(off)).not.toThrow();
    expect(documentBlocks(off).blocks).toEqual(documentBlocks(on).blocks);
  });
});
