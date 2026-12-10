// CB-15: what importing a backup's project.json does today. These tests record the current
// behaviour (they are the reason the Restore cards exist); they change no product code.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { storage, setDesktopForTesting } from "../storage";
import { createPendingAsset, createPendingPageCopy } from "../assets/assets";
import { createPendingPdf } from "../assets/pdf";
import { newProject, textOf, type Project } from "../model";
import { readProjectArchive } from "../projectArchive";
import { recoveredProject } from "../organization/duplicate";

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: vi.fn(() => false),
  invoke: vi.fn(),
}));

function png(width: number, height: number): Uint8Array {
  const b = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52];
  const be = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  b.push(...be(width), ...be(height), 8, 2, 0, 0, 0, 0, 0, 0, 0);
  return Uint8Array.from(b);
}

// Isolated in-memory stand-ins for the browser preview's localStorage and IndexedDB:
// nothing here touches a real project or backup.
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

/** A project like the one a backup copies into project.json: an image, a source PDF and a saved page copy, by reference only. */
async function backupLikeProject() {
  const image = await createPendingAsset(png(10, 10));
  const pdf = await createPendingPdf(new TextEncoder().encode("%PDF-1.4\n1 0 obj <<>> endobj\n%%EOF"));
  const copy = await createPendingPageCopy("<main>Saved page</main>");
  const project = newProject("Backed up");
  const content = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Keep this." }] },
      { type: "image", attrs: { assetId: image.id, alt: "Map" } },
    ],
  };
  project.entries[0] = { ...project.entries[0], content, text: textOf(content) };
  project.research!.sources.push(
    { id: "s-pdf", kind: "book", title: "With a PDF", authors: [], pdf: { assetId: pdf.id, name: "a.pdf", byteLength: pdf.bytes.length } },
    {
      id: "s-page", kind: "website", title: "With a page copy", authors: [], url: "https://example.org/",
      snapshot: { assetId: copy.id, fetchedAt: "2026-01-02T03:04:05.000Z" },
    },
  );
  return { project, image, pdf, copy };
}

/** The same project with only one kind of reference left, as recovered (new ids). */
function recoveredWith(project: Project, keep: "image" | "pdf" | "page"): Project {
  const p = recoveredProject(structuredClone(project));
  if (keep !== "image") {
    p.entries[0] = {
      ...p.entries[0],
      content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Keep this." }] }] },
    };
  }
  p.research!.sources = p.research!.sources.filter((s) => (keep === "pdf" ? s.pdf : keep === "page" ? s.snapshot : false));
  return p;
}

describe("importing a backup's project.json (browser preview store)", () => {
  beforeEach(() => {
    setDesktopForTesting(false);
    (globalThis as any).localStorage = createMemoryStorage();
    (globalThis as any).indexedDB = fakeIndexedDB();
    idbData.clear();
    vi.clearAllMocks();
  });

  it("today's import of a backup project.json brings no assets", async () => {
    const { project, image, pdf, copy } = await backupLikeProject();
    // A backup's project.json is the plain Project (not the v2 archive), pretty-printed.
    const read = await readProjectArchive(JSON.stringify(project, null, 2));
    expect(read.assets).toEqual([]);
    expect(read.ignoredAssetIds).toEqual([]);
    // The references arrive intact: the pictures and PDFs are named but not carried.
    expect(read.project.research!.sources[0].pdf!.assetId).toBe(pdf.id);
    expect(read.project.research!.sources[1].snapshot!.assetId).toBe(copy.id);
    expect(JSON.stringify(read.project.entries[0].content)).toContain(image.id);
  });

  it("a recovered backup project is refused when its image was not brought along, and nothing is stored", async () => {
    const { project } = await backupLikeProject();
    const read = await readProjectArchive(JSON.stringify(project));
    const recovered = recoveredProject(read.project);
    await expect(storage.createProjectWithAssets(recovered, read.assets)).rejects.toThrow(
      "An image in this edit is missing from the project's storage; nothing was saved. Your recovery journal has been kept.",
    );
    await expect(storage.load(recovered.id)).rejects.toThrow();
  });

  it("a recovered project that names only a page copy is refused too", async () => {
    const { project } = await backupLikeProject();
    const recovered = recoveredWith(project, "page");
    await expect(storage.createProjectWithAssets(recovered, [])).rejects.toThrow(
      "A saved source page is missing from the project's storage; nothing was saved.",
    );
    await expect(storage.load(recovered.id)).rejects.toThrow();
  });

  it("a recovered project that names only a source PDF is accepted, but the PDF cannot be read", async () => {
    const { project, pdf } = await backupLikeProject();
    const recovered = recoveredWith(project, "pdf");
    await storage.createProjectWithAssets(recovered, []);
    expect((await storage.load(recovered.id)).research!.sources[0].pdf!.assetId).toBe(pdf.id);
    await expect(storage.readPdf(recovered.id, pdf.id)).rejects.toThrow("This PDF is not stored in this project.");
  });
});
