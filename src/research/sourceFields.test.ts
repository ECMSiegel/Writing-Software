import { beforeEach, describe, expect, it, vi } from "vitest";
import fixtureJson from "../../tests/fixtures/chicago-source-fields.json";
import { validateProject, type Project } from "../model";
import { storage, setDesktopForTesting } from "../storage";
import { duplicateProject } from "../organization/duplicate";
import { createProjectArchive, readProjectArchive } from "../projectArchive";
import { projectMarkdown } from "../export/textExport";
import { SaveQueue, recover, headerOf, type Journal } from "../save-queue";
import { mergeSourceFields } from "./sourceMerge";
import type { Source } from "./types";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: vi.fn(() => false), invoke: vi.fn() }));

// CH-1 (0.6.0): every new source detail must come out of every route a project travels exactly as it went in.
// Unknown keys already ride through the TypeScript routes, so these tests guard against a future route that copies fields by name;
// the doctored copy (with the new keys deleted) at the bottom shows the comparison is not vacuous.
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

describe("the fixture itself", () => {
  it("uses every new field at least once, on one source of each kind", () => {
    const used = new Set(fixture.research!.sources.flatMap((s) => Object.keys(s)));
    for (const key of NEW_SOURCE_KEYS) expect(used.has(key), key).toBe(true);
    expect(new Set(fixture.research!.sources.map((s) => s.kind)).size).toBe(11);
    const creatorKeys = new Set(fixture.research!.sources.flatMap((s) => (s.creators ?? []).flatMap((c) => Object.keys(c))));
    for (const key of ["organization", "abbreviation", "suffix"]) expect(creatorKeys.has(key), key).toBe(true);
    expect(expected.locatorLabels).toEqual(["page", "timestamp"]);
    expect(expected.zoteroVersion).toBe(4821);
  });
  it("is a valid project", () => {
    expect(() => validateProject(fixture)).not.toThrow();
  });
});

describe("new source details survive every route", () => {
  beforeEach(() => {
    setDesktopForTesting(false);
    const map = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, String(v)),
      removeItem: (k: string) => void map.delete(k),
      clear: () => void map.clear(),
      key: (i: number) => Array.from(map.keys())[i] ?? null,
      get length() { return map.size; },
    };
  });

  it("a JSON round trip (the stand-in for the native save and the journal copy)", () => {
    const copy = JSON.parse(JSON.stringify(fixture)) as Project;
    validateProject(copy);
    expect(newDetails(copy)).toEqual(expected);
    expect(copy.research).toEqual(fixture.research);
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

  it("the Markdown export runs", () => {
    const text = projectMarkdown(fixture as never);
    expect(text).toContain("Cited twice.");
  });

  it("a selected field of an import update", () => {
    const old = fixture.research!.sources.find((s) => s.id === "src-journal")!;
    const draft = { ...structuredClone(old), articleNumber: "e0999", status: "in press" } as Omit<Source, "id">;
    const merged = mergeSourceFields(old, draft, ["articleNumber", "status"]);
    expect(merged.articleNumber).toBe("e0999");
    expect(merged.status).toBe("in press");
    expect(old.articleNumber).toBe("e0457");
  });

  it("the comparison is not vacuous: a copy with the new keys deleted does not match", () => {
    const doctored = structuredClone(fixture);
    for (const s of doctored.research!.sources) {
      for (const key of NEW_SOURCE_KEYS) delete (s as unknown as Record<string, unknown>)[key];
      for (const c of s.creators ?? []) { delete c.organization; delete c.abbreviation; delete c.suffix; }
    }
    for (const f of doctored.research!.footnotes) delete f.locatorLabel;
    delete (doctored.research as unknown as Record<string, unknown>).zoteroVersion;
    expect(newDetails(doctored)).not.toEqual(expected);
    expect(JSON.parse(JSON.stringify(doctored)).research).not.toEqual(fixture.research);
  });
});
