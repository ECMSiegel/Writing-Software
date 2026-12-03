import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyLibrary, type LibraryState } from "../library/folders";
import type { Summary, Project } from "../model";
import { setDesktopForTesting } from "../storage";
import {
  folderSources,
  folderSourcesResult,
  readFolderSourcesResult,
} from "../native/sources";
import type { Source } from "./types";
import {
  copyFolderSource,
  folderSourceCandidates,
  siblingProjectIds,
  skippedLine,
} from "./folderSources";

const summary = (id: string): Summary => ({
  id,
  title: id,
  updatedAt: "2026-12-01T00:00:00Z",
});

const source = (id: string, fields: Partial<Source> = {}): Source => ({
  id,
  kind: "book",
  title: id,
  authors: [],
  ...fields,
});

afterEach(() => {
  vi.unstubAllGlobals();
  setDesktopForTesting(false);
});

it("reads sibling source records from browser-preview project storage", async () => {
  const remote = {
    id: "remote",
    title: "Preview sibling",
    research: { sources: [source("preview-source")], notes: [], footnotes: [] },
  };
  setDesktopForTesting(false);
  vi.stubGlobal("localStorage", {
    getItem: vi.fn((key: string) =>
      key === "folio.preview.project.remote" ? JSON.stringify(remote) : null,
    ),
  });

  await expect(folderSources(["remote"])).resolves.toEqual([
    {
      projectId: "remote",
      projectTitle: "Preview sibling",
      sources: [source("preview-source")],
    },
  ]);
});

it("names a preview sibling it cannot read and still lists the others", async () => {
  const good = { id: "good", title: "Good", research: { sources: [] } };
  const bad = { id: "bad", title: "Bad one", research: { sources: "oops" } };
  const stored: Record<string, string> = {
    "folio.preview.project.good": JSON.stringify(good),
    "folio.preview.project.bad": JSON.stringify(bad),
    "folio.preview.project.broken": "{not json",
  };
  setDesktopForTesting(false);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored[key] ?? null,
  });

  const result = await folderSourcesResult(["good", "bad", "broken"]);
  expect(result.projects.map((p) => p.projectId)).toEqual(["good"]);
  expect(result.skipped).toEqual([
    { projectId: "bad", title: "Bad one" },
    { projectId: "broken", title: "broken" },
  ]);
});

describe("readFolderSourcesResult", () => {
  it("reads the object answer and an older plain list", () => {
    const item = { projectId: "a", projectTitle: "A", sources: [] };
    expect(
      readFolderSourcesResult({
        projects: [item],
        skipped: [{ projectId: "b", title: "B" }],
      }),
    ).toEqual({ projects: [item], skipped: [{ projectId: "b", title: "B" }] });
    expect(readFolderSourcesResult([item])).toEqual({
      projects: [item],
      skipped: [],
    });
    expect(readFolderSourcesResult(null)).toEqual({
      projects: [],
      skipped: [],
    });
  });
});

describe("skippedLine", () => {
  it("is null when nothing was skipped and names each project otherwise", () => {
    expect(skippedLine([])).toBeNull();
    expect(
      skippedLine([
        { projectId: "x", title: "Essay" },
        { projectId: "y", title: "" },
      ]),
    ).toBe("Could not read: Essay, y");
  });
});

describe("siblingProjectIds", () => {
  it("returns only other listed projects in the same direct folder", () => {
    const state: LibraryState = {
      ...emptyLibrary,
      folders: [
        { id: "folder-a", name: "A", parent: null },
        { id: "folder-b", name: "B", parent: "folder-a" },
      ],
      placement: {
        current: "folder-b",
        sibling: "folder-b",
        parent: "folder-a",
        elsewhere: "other-folder",
      },
    };
    const library = {
      state,
      projects: [
        summary("current"),
        summary("sibling"),
        summary("parent"),
        summary("elsewhere"),
        summary("top-level"),
      ],
    };

    expect(siblingProjectIds(library, "current")).toEqual(["sibling"]);
  });

  it("uses the project listing to include other unfiled top-level projects", () => {
    const library = {
      state: emptyLibrary,
      projects: [summary("current"), summary("other"), summary("filed")],
    };
    const filedState: LibraryState = {
      ...emptyLibrary,
      folders: [{ id: "folder", name: "Folder", parent: null }],
      placement: { filed: "folder" },
    };

    expect(
      siblingProjectIds({ ...library, state: filedState }, "current"),
    ).toEqual(["other"]);
  });
});

describe("folder source choices", () => {
  it("offers only sourceMerge new sources from the sibling projects", () => {
    const current: Pick<Project, "id" | "research"> = {
      id: "current",
      research: {
        sources: [
          source("local", { title: "A similar work", doi: "10.1234/shared" }),
        ],
        notes: [],
        footnotes: [],
      },
    };
    const exact = source("exact", { doi: "https://doi.org/10.1234/shared" });
    const possible = source("possible", { title: "A similar work" });
    const unique = source("unique", { title: "A separate work", year: "2024" });

    const choices = folderSourceCandidates(current, [
      {
        projectId: "sibling",
        projectTitle: "Sibling",
        sources: [exact, possible, unique],
      },
    ]);

    expect(choices.map((item) => item.source.id)).toEqual(["unique"]);
    expect(choices[0]).toMatchObject({
      projectId: "sibling",
      projectTitle: "Sibling",
    });
  });

  it("copies source details with a fresh id and without project-local assets", () => {
    const original = source("remote", {
      title: "A saved page",
      doi: "10.2/saved",
      pdf: { assetId: "remote-pdf", name: "source.pdf", byteLength: 10 },
      snapshot: { assetId: "remote-page", fetchedAt: "2026-12-01T00:00:00Z" },
    });

    expect(copyFolderSource(original, () => "new-id")).toEqual({
      id: "new-id",
      kind: "book",
      title: "A saved page",
      authors: [],
      doi: "10.2/saved",
    });
  });
});
