// CB-15: what importing a backup's project.json does today. These tests record the current
// behaviour (they are the reason the Restore cards exist); they change no product code.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { storage, setDesktopForTesting } from "../storage";
import { createPendingAsset, createPendingPageCopy } from "../assets/assets";
import { createPendingPdf } from "../assets/pdf";
import { newProject, textOf, type Project } from "../model";
import { readProjectArchive } from "../projectArchive";
import { recoveredProject } from "../organization/duplicate";
import { restoreFromBackup, type BackupContents, type RestoreIo } from "./restore";
import type { PendingAsset } from "../assets/types";
import type { PendingPdf } from "../assets/pdf";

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

// CB-17: building a new project from a backup folder, with fake IO (no folder, no store is touched).
describe("restoreFromBackup", () => {
  const pdfBytes = (n: number) => new TextEncoder().encode(`%PDF-1.4\n${n} 0 obj <<>> endobj\n%%EOF`);

  /** A backup of a project with one image, one page copy and two PDFs (one a source's, one kept in Research). */
  async function backup() {
    const { project, image, pdf, copy } = await backupLikeProject();
    const pdf2 = await createPendingPdf(pdfBytes(2));
    project.research!.pdfs = [{ id: "r1", name: "second.pdf", assetId: pdf2.id, byteLength: pdf2.bytes.length }];
    const files = new Map<string, Uint8Array>([
      [`${image.id}.png`, image.bytes],
      [`${copy.id}.html`, copy.bytes],
      [`${pdf.id}.pdf`, pdf.bytes],
      [`${pdf2.id}.pdf`, pdf2.bytes],
    ]);
    return { project, image, pdf, pdf2, copy, files };
  }

  function fakeIo(project: Project, files: Map<string, Uint8Array>) {
    const log = {
      created: [] as { project: Project; assets: PendingAsset[] }[],
      staged: [] as { projectId: string; pdf: PendingPdf }[],
      reads: [] as string[],
      failStage: new Set<string>(),
    };
    const io: RestoreIo = {
      readBackup: async (): Promise<BackupContents> => ({
        projectJson: JSON.stringify(project, null, 2),
        files: [...files].map(([name, bytes]) => ({ name, byteLength: bytes.length })),
      }),
      readBackupFile: async (_folder, name) => {
        log.reads.push(name);
        const bytes = files.get(name);
        if (!bytes) throw new Error("no such file");
        return bytes;
      },
      createProjectWithAssets: async (p, assets) => void log.created.push({ project: p, assets }),
      stagePdf: async (projectId, pdf) => {
        if (log.failStage.has(pdf.id)) throw new Error("disk full");
        log.staged.push({ projectId, pdf });
      },
    };
    return { io, log };
  }

  it("(a) builds a new project and sends the picture and page copy with it and each PDF on its own", async () => {
    const { project, image, pdf, pdf2, copy, files } = await backup();
    const { io, log } = fakeIo(project, files);
    const result = await restoreFromBackup("/backups/p/2026-01-01 1200", io);
    expect(result.id).not.toBe(project.id);
    expect(result.title).toBe("Backed up (recovered)");
    expect(result.missingPdfs).toBe(0);
    expect(log.created).toHaveLength(1);
    expect(log.created[0].project.id).toBe(result.id);
    expect(log.created[0].assets.map((a) => a.id).sort()).toEqual([image.id, copy.id].sort());
    expect(log.staged.map((s) => [s.projectId, s.pdf.id]).sort()).toEqual([[result.id, pdf.id], [result.id, pdf2.id]].sort());
    // The restored project still names its PDFs.
    expect(log.created[0].project.research!.sources[0].pdf!.assetId).toBe(pdf.id);
  });

  it("(b) restoring the same backup twice makes two projects and replaces nothing", async () => {
    const { project, files } = await backup();
    const { io, log } = fakeIo(project, files);
    const one = await restoreFromBackup("/b", io);
    const two = await restoreFromBackup("/b", io);
    expect(one.id).not.toBe(two.id);
    expect(new Set([project.id, one.id, two.id]).size).toBe(3);
    expect(log.created.map((c) => c.project.id)).toEqual([one.id, two.id]);
    expect(log.created[0].project.entries[0].id).not.toBe(log.created[1].project.entries[0].id);
  });

  it("(c) a PDF the backup does not hold is counted and the restore still goes ahead", async () => {
    const { project, pdf2, files } = await backup();
    files.delete(`${pdf2.id}.pdf`);
    const { io, log } = fakeIo(project, files);
    const result = await restoreFromBackup("/b", io);
    expect(result.missingPdfs).toBe(1);
    expect(log.created).toHaveLength(1);
    expect(log.staged).toHaveLength(1);
  });

  it("(d) a missing picture or page copy stops everything before anything is created", async () => {
    const one = await backup();
    one.files.delete(`${one.image.id}.png`);
    const first = fakeIo(one.project, one.files);
    await expect(restoreFromBackup("/b", first.io)).rejects.toThrow(
      "This backup is missing 1 picture, so it cannot be restored. Nothing was created.",
    );
    expect(first.log.created).toEqual([]);
    expect(first.log.staged).toEqual([]);

    const two = await backup();
    two.files.delete(`${two.image.id}.png`);
    two.files.delete(`${two.copy.id}.html`);
    const second = fakeIo(two.project, two.files);
    await expect(restoreFromBackup("/b", second.io)).rejects.toThrow("This backup is missing 2 pictures, so it cannot be restored. Nothing was created.");
    expect(second.log.created).toEqual([]);
  });

  it("(e) a file whose bytes do not match its name is refused before anything is created", async () => {
    for (const kind of ["image", "pdf"] as const) {
      const b = await backup();
      const name = kind === "image" ? `${b.image.id}.png` : `${b.pdf.id}.pdf`;
      const other = kind === "image" ? png(11, 11) : pdfBytes(99);
      b.files.set(name, other);
      const { io, log } = fakeIo(b.project, b.files);
      await expect(restoreFromBackup("/b", io)).rejects.toThrow("Nothing was created.");
      expect(log.created).toEqual([]);
      expect(log.staged).toEqual([]);
    }
  });

  it("(f) a file the project does not name is never read", async () => {
    const b = await backup();
    const stray = await createPendingAsset(png(3, 3));
    b.files.set(`${stray.id}.png`, stray.bytes);
    b.files.set("notes.txt", new Uint8Array([1]));
    const { io, log } = fakeIo(b.project, b.files);
    await restoreFromBackup("/b", io);
    expect(log.reads).not.toContain(`${stray.id}.png`);
    expect(log.reads).not.toContain("notes.txt");
    expect(log.created[0].assets.map((a) => a.id)).not.toContain(stray.id);
  });

  it("(g) with no io and not on the Mac it says so", async () => {
    setDesktopForTesting(false);
    await expect(restoreFromBackup("/b")).rejects.toThrow("Restore needs the Mac app.");
  });

  it("a PDF that will not attach after the project exists is named, and the project stays", async () => {
    const b = await backup();
    const { io, log } = fakeIo(b.project, b.files);
    log.failStage.add(b.pdf.id);
    await expect(restoreFromBackup("/b", io)).rejects.toThrow('Restored "Backed up (recovered)" but could not attach 1 PDF: a.pdf.');
    expect(log.created).toHaveLength(1);
    expect(log.staged.map((s) => s.pdf.id)).toEqual([b.pdf2.id]);
  });

  it("through the preview store, the restored project reads back and its PDF opens", async () => {
    setDesktopForTesting(false);
    (globalThis as any).localStorage = createMemoryStorage();
    (globalThis as any).indexedDB = fakeIndexedDB();
    idbData.clear();
    const b = await backup();
    const { io } = fakeIo(b.project, b.files);
    const real: RestoreIo = {
      ...io,
      createProjectWithAssets: (p, a) => storage.createProjectWithAssets(p, a),
      stagePdf: (id, pdf) => storage.stagePdf(id, pdf),
    };
    const result = await restoreFromBackup("/b", real);
    expect((await storage.load(result.id)).title).toBe("Backed up (recovered)");
    expect((await storage.readPdf(result.id, b.pdf.id)).bytes).toEqual(b.pdf.bytes);
    expect((await storage.readAsset(result.id, b.image.id)).id).toBe(b.image.id);
  });
});
