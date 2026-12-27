import { describe, expect, it } from "vitest";
import { newProject, type Project } from "../model";
import type { Source } from "../research/types";
import type { ExportProject } from "./document";
import { exportMenuRows, type ExportRow } from "./exportRows";

/** A Blank project: one empty section, no sources. */
const empty = (): Project => newProject("Rows");

function withHeadingAndSource(): Project {
  const project = empty();
  project.entries = [
    {
      ...project.entries[0],
      content: { type: "doc", content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "A heading" }] }] },
    },
  ];
  project.research = { ...project.research!, sources: [{ id: "s1" } as Source] };
  return project;
}

const ticks = (project: ExportProject) => exportMenuRows(project).filter((row): row is Extract<ExportRow, { kind: "tick" }> => row.kind === "tick");

describe("exportMenuRows", () => {
  it("says why a tick is off on an empty project, and still shows what is stored", () => {
    expect(ticks(empty()).map(({ key, checked, reason }) => [key, checked, reason])).toEqual([
      ["toc", false, "No headings yet"],
      ["bibliography", true, "No sources yet"],
    ]);
  });

  it("is ticked from the project's own document settings", () => {
    const project: ExportProject = { ...withHeadingAndSource(), documentSettings: { toc: true, bibliography: false } };
    expect(ticks(project).map((row) => row.checked)).toEqual([true, false]);
    // Drawing the rows writes nothing: a project that never set "toc" keeps none.
    const untouched = withHeadingAndSource();
    const before = JSON.stringify(untouched);
    exportMenuRows(untouched);
    expect(JSON.stringify(untouched)).toBe(before);
  });
});
