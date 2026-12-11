import { beforeEach, describe, expect, it, vi } from "vitest";
import { newProject, validateProject, type Project } from "../model";
import { storage, setDesktopForTesting } from "../storage";
import { duplicateEntry, duplicateProject } from "../organization/duplicate";
import { importFragment, mergeMissingResearch } from "../organization/operations";
import { createProjectArchive, readProjectArchive } from "../projectArchive";
import { SaveQueue, recover, headerOf, type Journal } from "../save-queue";
import { citationStyleOf } from "./citationStyle";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: vi.fn(() => false), invoke: vi.fn() }));

// AP-1 (0.6.0): `research.citationStyle` and `Footnote.narrative` are optional, additive saved data.
// Both must come out of every route a project travels exactly as they went in; absent means Chicago.
function apaProject(): Project {
  const p = newProject("APA fields");
  p.entries[0].content = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Okafor " }, { type: "footnoteReference", attrs: { id: "fn-1" } }] }],
  };
  p.research = {
    sources: [{ id: "s1", kind: "book", title: "Cradle", authors: ["Okafor, Ada"], year: "2019" }],
    notes: [],
    footnotes: [{ id: "fn-1", text: "", sourceId: "s1", locator: "104", narrative: true, apaMove: { punctuation: ".", quote: "”", space: true, marks: 1 } }],
    citationStyle: "apa",
  };
  return p;
}
// AP-24 adds `Footnote.apaMove` (what the switch to APA moved), which must ride every route the same way.
const fields = (p: Project) => ({ style: p.research?.citationStyle, narrative: p.research?.footnotes.map((f) => f.narrative), move: p.research?.footnotes.map((f) => f.apaMove) });
const sent = { style: "apa", narrative: [true], move: [{ punctuation: ".", quote: "”", space: true, marks: 1 }] };

describe("the APA fields survive every route", () => {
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

  it("validateProject accepts them and a JSON round trip keeps them", () => {
    const p = apaProject();
    expect(() => validateProject(p)).not.toThrow();
    const copy = JSON.parse(JSON.stringify(p)) as Project;
    validateProject(copy);
    expect(fields(copy)).toEqual(sent);
    expect(citationStyleOf(copy.research)).toBe("apa");
  });

  it("the browser-preview save, a snapshot and a restore", async () => {
    const p = apaProject();
    await storage.createProjectWithAssets(p, []);
    expect(fields(await storage.load(p.id))).toEqual(sent);
    const named = await storage.snapshot(p.id, "APA fields");
    expect(fields(await storage.version(p.id, named, false))).toEqual(sent);
    const next = { ...structuredClone(p), revision: 2 };
    await storage.save({ header: headerOf(next), entries: next.entries, baseRevision: 1 });
    expect(fields(await storage.load(p.id))).toEqual(sent);
    expect(fields(await storage.version(p.id, "1", true))).toEqual(sent);
  });

  it("the recovery journal (kept in TypeScript, in save-queue.ts)", () => {
    vi.useFakeTimers();
    try {
      const map = new Map<string, string>();
      const journal: Journal = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
      const p = apaProject();
      new SaveQueue(async () => {}, journal, () => {}).enqueue(p);
      expect(fields(recover(null, journal, p.id)!)).toEqual(sent);
    } finally {
      vi.useRealTimers();
    }
  });

  it("the project archive, written and read back", async () => {
    const text = await createProjectArchive(apaProject(), async () => { throw new Error("no assets expected"); });
    expect(fields((await readProjectArchive(text)).project)).toEqual(sent);
  });

  it("duplicating a section and duplicating a project", () => {
    const p = apaProject();
    const copy = duplicateEntry(p, p.entries[0].id);
    expect(copy.research?.citationStyle).toBe("apa");
    expect(copy.research!.footnotes.map((f) => f.narrative)).toEqual([true, true]);
    expect(copy.research!.footnotes.map((f) => f.apaMove)).toEqual([sent.move[0], sent.move[0]]);
    expect(fields(duplicateProject(p, []).project)).toEqual(sent);
  });

  it("moving a section to another project: the note keeps its flag, the target keeps its own style", () => {
    const source = apaProject();
    const target = newProject("Chicago target");
    const moved = importFragment(target, source, source.entries[0]);
    expect(moved.research!.footnotes.map((f) => f.narrative)).toEqual([true]);
    expect(moved.research!.footnotes.map((f) => f.apaMove)).toEqual(sent.move);
    expect(moved.research!.citationStyle).toBeUndefined();
    expect(citationStyleOf(moved.research)).toBe("chicago");
    const intoApa = importFragment(apaProject(), newProject("Plain source"), newProject("Plain source").entries[0]);
    expect(intoApa.research!.citationStyle).toBe("apa");
  });

  it("restoring a passage (mergeMissingResearch) in both directions", () => {
    const apa = apaProject().research!;
    const chicago = { sources: [], notes: [], footnotes: [] };
    expect(mergeMissingResearch(apa, chicago).citationStyle).toBe("apa");
    expect(mergeMissingResearch(apa, apa).footnotes.map((f) => f.narrative)).toEqual([true]);
    expect(mergeMissingResearch(apa, apa).footnotes.map((f) => f.apaMove)).toEqual(sent.move);
    const brought = mergeMissingResearch(chicago, apa);
    expect(brought.footnotes.map((f) => f.narrative)).toEqual([true]);
    expect(brought.footnotes.map((f) => f.apaMove)).toEqual(sent.move);
    expect(brought.citationStyle).toBeUndefined();
  });
});

describe("validation", () => {
  it("rejects a citation style that is neither chicago nor apa", () => {
    const p = apaProject();
    (p.research as { citationStyle?: unknown }).citationStyle = "mla";
    expect(() => validateProject(p)).toThrow("Invalid research data.");
  });
  it("rejects a narrative flag that is not a boolean", () => {
    const p = apaProject();
    (p.research!.footnotes[0] as { narrative?: unknown }).narrative = "yes";
    expect(() => validateProject(p)).toThrow("Invalid research note.");
  });
  it("a project without the keys validates and stays Chicago, unchanged", () => {
    const p = newProject("Plain");
    const before = JSON.stringify(p);
    expect(() => validateProject(p)).not.toThrow();
    expect(JSON.stringify(p)).toBe(before);
    expect(citationStyleOf(p.research)).toBe("chicago");
    p.research!.citationStyle = "chicago";
    expect(() => validateProject(p)).not.toThrow();
  });
});
