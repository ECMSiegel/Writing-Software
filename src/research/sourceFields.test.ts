import { beforeEach, describe, expect, it, vi } from "vitest";
import fixtureJson from "../../tests/fixtures/chicago-source-fields.json";
import type { Project } from "../model";
import { storage, setDesktopForTesting } from "../storage";
import { duplicateProject } from "../organization/duplicate";
import { createProjectArchive, readProjectArchive } from "../projectArchive";
import { SaveQueue, recover, headerOf, type Journal } from "../save-queue";
import { memoryStorage } from "../test/memoryStorage";

// CH-1 (0.6.0): every new source detail must come out of every route a project travels exactly as it went in.
// Unknown keys already ride through the TypeScript routes, so these tests guard against a future route that copies fields by name.
const fixture = fixtureJson as unknown as Project;
const NEW_SOURCE_KEYS = [
  "articleNumber", "reportNumber", "genre", "medium", "duration", "archive", "archiveLocation", "unpublished", "eventPlace", "eventDate",
  "section", "periodicalKind", "status", "originalDate", "season", "episode", "changesOverTime", "notInZotero",
] as const;

/** Only the new details, so a failure names the one that was lost. */
function newDetails(project: Project) {
  const research = project.research!;
  return {
    sources: research.sources.map((s) => ({
      id: s.id,
      ...Object.fromEntries(NEW_SOURCE_KEYS.map((key) => [key, (s as unknown as Record<string, unknown>)[key]])),
      creators: s.creators?.map(({ organization, abbreviation, suffix }: Record<string, unknown>) => ({ organization, abbreviation, suffix })),
    })),
    locatorLabels: research.footnotes.map((f) => f.locatorLabel),
    zoteroVersion: (research as unknown as Record<string, unknown>).zoteroVersion,
  };
}
const expected = newDetails(fixture);

describe("new source details survive every route", () => {
  beforeEach(() => {
    setDesktopForTesting(false);
    (globalThis as any).localStorage = memoryStorage();
  });

  it("the browser-preview save, a snapshot and a restore", async () => {
    await storage.createProjectWithAssets(fixture, []);
    expect(newDetails(await storage.load(fixture.id))).toEqual(expected);
    const named = await storage.snapshot(fixture.id, "Chicago fields");
    expect(newDetails(await storage.version(fixture.id, named, false))).toEqual(expected);
    const next = { ...structuredClone(fixture), revision: 2 };
    await storage.save({ header: headerOf(next), entries: next.entries, baseRevision: 1 });
    expect(newDetails(await storage.load(fixture.id))).toEqual(expected);
    expect(newDetails(await storage.version(fixture.id, "1", true))).toEqual(expected);
    expect((await storage.load(fixture.id)).research).toEqual(fixture.research);
  });

  it("the recovery journal (the browser keeps it in TypeScript, in save-queue.ts)", () => {
    vi.useFakeTimers();
    try {
      const map = new Map<string, string>();
      const journal: Journal = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
      const queue = new SaveQueue(async () => {}, journal, () => {});
      queue.enqueue(fixture);
      const recovered = recover(null, journal, fixture.id)!;
      expect(newDetails(recovered)).toEqual(expected);
      expect(recovered.research).toEqual(fixture.research);
    } finally {
      vi.useRealTimers();
    }
  });

  it("duplicating a project", () => {
    const { project } = duplicateProject(fixture, []);
    expect(project.id).not.toBe(fixture.id);
    expect(newDetails(project)).toEqual(expected);
  });

  it("the project archive, written and read back", async () => {
    const text = await createProjectArchive(fixture, async () => { throw new Error("no assets expected"); });
    const { project } = await readProjectArchive(text);
    expect(newDetails(project)).toEqual(expected);
  });
});
