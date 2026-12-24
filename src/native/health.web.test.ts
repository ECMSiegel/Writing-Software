import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { entry, newProject, type Project } from "../model";
import { webHome } from "../storeHomes/web/webHome";
import { lastCopyKey } from "../storeHomes/types";
import { projectHealth } from "./health";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => false, invoke: vi.fn(async () => undefined) }));

let records: Record<string, string>;
let project: Project;

const copied = (revision: number, outcome: "saved" | "handed", at = "2026-12-01T10:00:00.000Z") => {
  records[lastCopyKey(project.id)] = JSON.stringify({ at, revision, outcome });
};

beforeEach(() => {
  records = {};
  vi.stubGlobal("localStorage", { getItem: (k: string) => records[k] ?? null });
  vi.stubEnv("VITE_FOLIO_HOME", "web");
  project = { ...newProject("Tides"), revision: 3 };
  project.entries = [entry("section", "One")];
  project.order = [project.entries[0].id];
  vi.spyOn(webHome, "loadRaw").mockImplementation(async () => structuredClone(project));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("health in the web version", () => {
  it("gives the stored project's time and revision, and no copy", async () => {
    expect(await projectHealth(project.id)).toEqual({
      savedAt: project.updatedAt, revision: 3, check: "ok", safetyCopyAt: null, copyOutcome: undefined,
      changedSinceCopy: false, readableCopyCurrent: false,
    });
  });
  it("never calls a handed copy current, even of this revision", async () => {
    // Made later than the last change, so a rule that went by the time alone would call it current.
    copied(3, "handed", "2999-01-01T00:00:00.000Z");
    expect(await projectHealth(project.id)).toMatchObject({
      safetyCopyAt: "2999-01-01T00:00:00.000Z", copyOutcome: "handed", changedSinceCopy: false,
      readableCopyCurrent: false,
    });
  });
  it("calls a saved copy current only at the project's revision, whatever its time", async () => {
    copied(3, "saved");
    expect(await projectHealth(project.id)).toMatchObject({ changedSinceCopy: false, readableCopyCurrent: true });
    copied(2, "saved", "2999-01-01T00:00:00.000Z");
    expect(await projectHealth(project.id)).toMatchObject({ changedSinceCopy: true, readableCopyCurrent: false });
  });
  it("says why a project cannot be read, and claims nothing about it", async () => {
    copied(3, "saved");
    vi.mocked(webHome.loadRaw).mockRejectedValue(new Error("Part of this project's writing is missing."));
    expect(await projectHealth(project.id)).toEqual({
      savedAt: null, revision: null, check: "Part of this project's writing is missing.",
      safetyCopyAt: "2026-12-01T10:00:00.000Z", copyOutcome: "saved", changedSinceCopy: false,
      readableCopyCurrent: false,
    });
  });
});
