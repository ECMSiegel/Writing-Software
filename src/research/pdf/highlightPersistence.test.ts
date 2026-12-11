// PV-6: PDF highlights (research.highlights) must come back unchanged from every save path.
// Browser-preview store in isolated in-memory localStorage and IndexedDB: nothing here touches a real project.
// The native (Rust) twins of cases (a) to (c) are `highlights_survive_save_load_snapshot_and_incremental_save` in src-tauri/src/store.rs.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setDesktopForTesting, storage } from "../../storage";
import { createPendingPdf } from "../../assets/pdf";
import { newProject, validateProject, type Project } from "../../model";
import { headerOf } from "../../save-queue";
import { createProjectArchive, readProjectArchive } from "../../projectArchive";
import { duplicateEntry, duplicateProject, duplicateProjectWithAssets } from "../../organization/duplicate";
import { mergeMissingResearch } from "../../organization/operations";
import { mergeSourceFields } from "../sourceMerge";
import { applyZoteroOutcome } from "../zoteroApply";
import { importMarkdownBundle, exportMarkdownBundle } from "../../export/markdownBundle";
import { addHighlight, highlightsFor, makeHighlight } from "./highlights";
import { buildPageText, type PdfTextItem } from "./pageText";
import type { ExportProject } from "../../export/document";
import type { PdfHighlight, ResearchData } from "../types";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: vi.fn(() => false), invoke: vi.fn() }));

const idbData = new Map<string, unknown>();
function fakeIndexedDB() {
  const req = <T,>(run: () => T) => {
    const r: Record<string, unknown> = {};
    queueMicrotask(() => {
      r.result = run();
      (r.onsuccess as (() => void) | undefined)?.();
    });
    return r;
  };
  const store = {
    put: (v: unknown, k: string) => req(() => void idbData.set(k, structuredClone(v))),
    get: (k: string) => req(() => structuredClone(idbData.get(k))),
  };
  const db = {
    objectStoreNames: { contains: () => true },
    createObjectStore: () => store,
    transaction: () => {
      const tx: Record<string, unknown> = {
        objectStore: () => ({
          put: (v: unknown, k: string) => {
            const r = store.put(v, k);
            queueMicrotask(() => queueMicrotask(() => (tx.oncomplete as () => void)?.()));
            return r;
          },
          get: store.get,
        }),
      };
      return tx;
    },
  };
  return {
    open: () => {
      const r: Record<string, unknown> = { result: db };
      queueMicrotask(() => (r.onsuccess as () => void)());
      return r;
    },
  };
}
function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k),
    clear: () => void map.clear(),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    get length() {
      return map.size;
    },
  } as Storage;
}

const item = (str: string, y: number): PdfTextItem => ({ str, hasEOL: true, transform: [12, 0, 0, 12, 50, y], width: str.length * 6, height: 12 });
const page = buildPageText(0, ["The editor read every marked phrase twice.", "A second marked line follows here."].map((l, n) => item(l, 700 - n * 14)), { width: 600, height: 800 });
const highlightAt = (assetId: string, phrase: string): PdfHighlight => {
  const start = page.joined.text.indexOf(phrase);
  return makeHighlight(page, "source-1", assetId, start, start + phrase.length, page.rectsFor("joined", start, start + phrase.length));
};

/** A project whose research holds a source with a PDF and two highlights on that PDF. */
async function highlighted() {
  const pdf = await createPendingPdf(new TextEncoder().encode("%PDF-1.4\n1 0 obj <<>> endobj\n%%EOF"));
  const project = newProject("Highlighted");
  project.research = {
    sources: [{ id: "source-1", kind: "book", title: "Held", authors: [], pdf: { assetId: pdf.id, name: "held.pdf", byteLength: pdf.bytes.length } }],
    notes: [],
    footnotes: [],
  };
  let research: ResearchData = project.research;
  for (const phrase of ["every marked phrase", "second marked line"]) research = addHighlight(research, highlightAt(pdf.id, phrase))!;
  project.research = research;
  const highlights = structuredClone(research.highlights!);
  expect(highlights).toHaveLength(2);
  validateProject(project);
  return { project, pdf, highlights };
}
const saveWhole = (p: Project, baseRevision: number | null) =>
  storage.save({ header: headerOf(p), entries: p.entries, baseRevision });

beforeEach(() => {
  setDesktopForTesting(false);
  (globalThis as any).localStorage = createMemoryStorage();
  (globalThis as any).indexedDB = fakeIndexedDB();
  idbData.clear();
  vi.clearAllMocks();
});

describe("highlights survive every save path (browser preview store)", () => {
  it("(a) save then load", async () => {
    const { project, highlights } = await highlighted();
    await saveWhole(project, null);
    expect((await storage.load(project.id)).research?.highlights).toEqual(highlights);
  });

  it("(b) an incremental save of one changed entry, then load", async () => {
    const { project, highlights } = await highlighted();
    await saveWhole(project, null);
    const next: Project = {
      ...project,
      revision: project.revision + 1,
      entries: [{ ...project.entries[0], text: "Changed", updatedAt: new Date().toISOString() }],
    };
    // The header carries `research` (it rides in the header's other fields); only the changed entry is sent.
    await storage.save({ header: headerOf(next), entries: next.entries, baseRevision: project.revision });
    const loaded = await storage.load(project.id);
    expect(loaded.entries[0].text).toBe("Changed");
    expect(loaded.research?.highlights).toEqual(highlights);
  });

  it("(c) automatic recovery versions and named snapshots hold the highlights", async () => {
    const { project, highlights } = await highlighted();
    await saveWhole(project, null);
    await saveWhole({ ...project, revision: project.revision + 1, entries: [{ ...project.entries[0], text: "Changed" }] }, project.revision);
    const history = await storage.versions(project.id, true);
    expect(history.map((v) => v.name)).toEqual(["Automatic recovery"]);
    expect((await storage.version(project.id, history[0].id, true)).research?.highlights).toEqual(highlights);
    const key = await storage.snapshot(project.id, "x");
    expect((await storage.version(project.id, key, false)).research?.highlights).toEqual(highlights);
  });

  it("(d) restoring a snapshot brings the highlights back into a project that lost them", async () => {
    const { project, highlights } = await highlighted();
    await saveWhole(project, null);
    const key = await storage.snapshot(project.id, "before");
    const snapshot = await storage.version(project.id, key, false);
    const lost: ResearchData = { ...project.research!, highlights: undefined };
    delete lost.highlights;
    const merged = mergeMissingResearch(lost, snapshot.research);
    expect(merged.highlights).toEqual(highlights);
    // Highlights the project already has stay, and the same id is never doubled.
    const again = mergeMissingResearch(project.research, snapshot.research);
    expect(again.highlights).toEqual(highlights);
  });
});

describe("highlights survive copies, merges and files", () => {
  it("(e) duplicate project keeps them, with the same PDF asset id", async () => {
    const { project, pdf, highlights } = await highlighted();
    const copy = duplicateProject(project, []).project;
    expect(copy.research?.highlights).toEqual(highlights);
    expect(copy.research?.highlights?.every((h) => h.assetId === pdf.id)).toBe(true);
    // With the PDF re-read and carried along, the copy still names the same asset id.
    const api = {
      readPdf: vi.fn(async () => pdf),
      readPageCopy: vi.fn(),
      createProjectWithAssets: vi.fn(async () => undefined),
    };
    const { project: whole } = await duplicateProjectWithAssets(project, [], api);
    expect(whole.id).not.toBe(project.id);
    expect(whole.research?.highlights).toEqual(highlights);
    expect(whole.research?.sources[0].pdf?.assetId).toBe(pdf.id);
    expect(api.createProjectWithAssets).toHaveBeenCalledTimes(1);
  });

  it("(f) duplicate entry keeps them", async () => {
    const { project, highlights } = await highlighted();
    const copy = duplicateEntry(project, project.entries[0].id);
    expect(copy.entries).toHaveLength(2);
    expect(copy.research?.highlights).toEqual(highlights);
  });

  it("(g) merging source fields never touches them, and the source keeps its PDF", async () => {
    const { project, pdf, highlights } = await highlighted();
    const research = project.research!;
    const { id: _id, ...candidate } = { ...research.sources[0], title: "Held (corrected)", pdf: undefined };
    const merged = mergeSourceFields(research.sources[0], candidate, ["title"]);
    expect(merged.title).toBe("Held (corrected)");
    expect(merged.pdf?.assetId).toBe(pdf.id);
    // The same recomposition the app does after a merge ({ ...research, sources }), and a Zotero outcome on top.
    const next = { ...research, sources: [merged] };
    expect(next.highlights).toEqual(highlights);
    const zotero = applyZoteroOutcome(next, { mode: "changed", removedSourceIds: ["source-1"], backSourceIds: [], version: 7 } as never);
    expect(zotero.highlights).toEqual(highlights);
    // Highlights are never deleted by the app: if the PDF reference were dropped they would stay and simply not be drawn.
    const { pdf: _dropped, ...withoutPdf } = merged;
    const orphaned = { ...research, sources: [withoutPdf] };
    expect(orphaned.highlights).toEqual(highlights);
    expect(highlightsFor(orphaned, pdf.id)).toEqual(highlights);
  });

  it("(h) the .json project archive round-trips them", async () => {
    const { project, highlights } = await highlighted();
    const text = await createProjectArchive(project, async () => {
      throw new Error("no images in this project");
    });
    const read = await readProjectArchive(text);
    expect(read.project.research?.highlights).toEqual(highlights);
  });

  it("(i) a plain project JSON (a backup's project.json) with highlights passes validateProject and keeps them", async () => {
    const { project, highlights } = await highlighted();
    const read = await readProjectArchive(JSON.stringify(project, null, 2));
    expect(() => validateProject(read.project)).not.toThrow();
    expect(read.project.research?.highlights).toEqual(highlights);
  });

  it("(j) the Markdown bundle does not carry highlights (a known limit), and importing it does not throw", async () => {
    const { project, highlights } = await highlighted();
    expect(highlights).toHaveLength(2);
    const zip = await exportMarkdownBundle(project as ExportProject, new Map());
    const draft = await importMarkdownBundle(zip, "highlighted.zip");
    expect(draft.project.research?.highlights).toBeUndefined();
    expect(() => validateProject(draft.project)).not.toThrow();
  });
});
