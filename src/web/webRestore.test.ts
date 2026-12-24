// O16: a backup folder as a browser hands it over, through the same restore the Mac runs. The store itself (one
// piece, a full store, deleting for good) is in tests-web/restore.spec.ts: there is no IndexedDB here.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPendingAsset, createPendingPageCopy, MAX_ASSET_BYTES } from "../assets/assets";
import { createPendingPdf } from "../assets/pdf";
import { newProject, TableShapeError, textOf } from "../model";
import { restoreFromBackup } from "../native/restore";
import { folderSourcesResult } from "../native/sources";
import { sweepTrash, trashNow } from "../native/trash";
import { storage } from "../storage";
import { webHome } from "../storeHomes/web/webHome";
import type { CompleteBundle } from "../storeHomes/types";
import { saidOf, webRestoreIo } from "./webRestore";

const NOT_A_BACKUP =
  "This folder is not a finished backup: choose one of the dated folders inside a project's backup folder.";
const MARKER = ".personal-word-backup.json";

const pdfBytes = (n: number) => new TextEncoder().encode(`%PDF-1.4\n${n} 0 obj <<>> endobj\n%%EOF`);
function png(width: number, height: number): Uint8Array {
  const b = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52];
  const be = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  b.push(...be(width), ...be(height), 8, 2, 0, 0, 0, 0, 0, 0, 0);
  return Uint8Array.from(b);
}

/** A dated backup folder of a project with a picture, a saved page and two PDFs, as paths inside it. */
async function backup() {
  const image = await createPendingAsset(png(10, 10));
  const copy = await createPendingPageCopy("<main>Saved page</main>");
  const pdf = await createPendingPdf(pdfBytes(1));
  const pdf2 = await createPendingPdf(pdfBytes(2));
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
  project.research!.pdfs = [{ id: "r1", name: "second.pdf", assetId: pdf2.id, byteLength: pdf2.bytes.length }];
  const files = new Map<string, string | Uint8Array>([
    ["project.json", JSON.stringify(project, null, 2)],
    ["manuscript.txt", "Keep this."],
    [MARKER, JSON.stringify({ projectId: project.id, madeAt: "2026-01-02T03:04:05Z" })],
    [`attachments/${image.id}.png`, image.bytes],
    [`attachments/${copy.id}.html`, copy.bytes],
    [`attachments/${pdf.id}.pdf`, pdf.bytes],
    [`attachments/${pdf2.id}.pdf`, pdf2.bytes],
  ]);
  return { project, image, copy, pdf, pdf2, files };
}

/** As a folder picker hands them over: each file says where it sits, the chosen folder first. */
const chosen = (files: Map<string, string | Uint8Array>) =>
  [...files].map(([path, body]) => {
    const file = new File([typeof body === "string" ? body : new Uint8Array(body)], path.split("/").at(-1)!);
    Object.defineProperty(file, "webkitRelativePath", { value: `2026-01-02 0304/${path}` });
    return file;
  });

const restore = (files: File[]) => restoreFromBackup("backup", webRestoreIo(files));

let written: CompleteBundle[];
beforeEach(() => {
  written = [];
  vi.spyOn(storage, "importComplete").mockImplementation(async (bundle) => {
    written.push(bundle);
    return { revision: 1 };
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("restoring a chosen backup folder", () => {
  it("writes a new project, its pictures and its PDFs in one piece", async () => {
    const b = await backup();
    const result = await restore(chosen(b.files));
    expect(result).toMatchObject({ title: "Backed up (recovered)", missingPdfs: 0 });
    expect(result.id).not.toBe(b.project.id);
    expect(written).toHaveLength(1);
    expect(written[0].mode).toEqual({ kind: "create" });
    expect(written[0].project.id).toBe(result.id);
    expect(written[0].versions).toEqual([]);
    expect(written[0].files.map((f) => f.id).sort()).toEqual([b.image.id, b.copy.id, b.pdf.id, b.pdf2.id].sort());
    expect(written[0].files.find((f) => f.id === b.pdf.id)!.meta).toEqual(b.pdf.meta);
    expect(written[0].allowedMissing).toEqual([]);
  });

  it("goes ahead without a PDF the backup does not hold, and counts it", async () => {
    const b = await backup();
    b.files.delete(`attachments/${b.pdf2.id}.pdf`);
    expect((await restore(chosen(b.files))).missingPdfs).toBe(1);
    expect(written[0].allowedMissing).toEqual([b.pdf2.id]);
  });

  it("refuses a missing or damaged file and writes nothing", async () => {
    const one = await backup();
    one.files.delete(`attachments/${one.image.id}.png`);
    await expect(restore(chosen(one.files))).rejects.toThrow(
      "This backup is missing 1 picture, so it cannot be restored. Nothing was created.",
    );
    const two = await backup();
    two.files.set(`attachments/${two.pdf.id}.pdf`, pdfBytes(99));
    await expect(restore(chosen(two.files))).rejects.toThrow(/is damaged .*Nothing was created\./);
    expect(written).toEqual([]);
  });

  it("restores without the hidden marker, which Safari never hands over", async () => {
    const b = await backup();
    b.files.delete(MARKER);
    expect((await restore(chosen(b.files))).title).toBe("Backed up (recovered)");
  });

  it("holds a marker that is handed over to the Mac's rule", async () => {
    const b = await backup();
    b.files.set(MARKER, JSON.stringify({ projectId: crypto.randomUUID(), madeAt: "" }));
    await expect(restore(chosen(b.files))).rejects.toThrow("This backup's marker does not match its project.");
    b.files.set(MARKER, "{");
    await expect(restore(chosen(b.files))).rejects.toThrow(NOT_A_BACKUP);
    b.files.set(MARKER, "{}");
    await expect(restore(chosen(b.files))).rejects.toThrow(NOT_A_BACKUP);
    expect(written).toEqual([]);
  });

  it("says in the Mac's words that a folder is no backup", async () => {
    const b = await backup();
    // The folder above the dated ones: its backups are not the chosen folder.
    const above = new Map([...b.files].map(([path, body]) => [`2026-01-02 0304/${path}`, body]));
    await expect(restore(chosen(above))).rejects.toThrow(NOT_A_BACKUP);
    await expect(restore(chosen(new Map([["notes.txt", "x"]])))).rejects.toThrow(NOT_A_BACKUP);
    b.files.delete("project.json");
    await expect(restore(chosen(b.files))).rejects.toThrow("This backup has no project.json.");
    for (const bad of ["{ not json", new Uint8Array([0xff, 0xfe, 0x7b])]) {
      b.files.set("project.json", bad);
      await expect(restore(chosen(b.files))).rejects.toThrow("This backup's project.json cannot be read.");
    }
    expect(written).toEqual([]);
  });

  it("refuses a file that is too large or cannot be read, in a sentence", async () => {
    const b = await backup();
    const at = (files: File[]) => files.find((f) => f.name === `${b.pdf.id}.pdf`)!;
    const large = chosen(b.files);
    Object.defineProperty(at(large), "size", { value: MAX_ASSET_BYTES + 1 });
    await expect(restore(large)).rejects.toThrow("A backup file is too large.");
    const gone = chosen(b.files);
    at(gone).arrayBuffer = () => Promise.reject(new DOMException("gone", "NotFoundError"));
    await expect(restore(gone)).rejects.toThrow("A backup file cannot be read.");
    expect(written).toEqual([]);
  });

  it("says a refusal's sentence, and never program text", async () => {
    expect(saidOf(new Error("This backup has no project.json."))).toBe("This backup has no project.json.");
    expect(saidOf(new TableShapeError("Table is not valid: spans, widths or rows are out of range."))).toMatch(/^Table is not valid/);
    // What a backup with something this editor does not know is really refused with.
    const b = await backup();
    b.project.entries[0].content = { type: "doc", content: [{ type: "nothing" }] } as never;
    b.files.set("project.json", JSON.stringify(b.project));
    const unknown = await restore(chosen(b.files)).then(() => null, (e: unknown) => e);
    for (const raw of [unknown, new TypeError("x is null"), new DOMException("x", "DataError"), "text"])
      expect(saidOf(raw)).toBe("That did not work.");
  });

  it("passes on the store's refusal", async () => {
    const b = await backup();
    vi.mocked(storage.importComplete).mockRejectedValue(new Error("This browser has no room left to save."));
    await expect(restore(chosen(b.files))).rejects.toThrow("This browser has no room left to save.");
  });
});

describe("the web home behind Recently deleted and a folder's sources", () => {
  beforeEach(() => vi.stubEnv("VITE_FOLIO_HOME", "web"));

  it("deletes for good through the web store, and nothing leaves on a timer", async () => {
    const purge = vi.spyOn(webHome, "purgeAside").mockResolvedValue();
    await trashNow("one");
    expect(purge).toHaveBeenCalledWith("one");
    expect(await sweepTrash(0)).toBe(0);
    expect(await sweepTrash(7)).toBe(0);
  });

  it("lists a folder's sources and skips a project it cannot read", async () => {
    const source = { id: "s", kind: "book", title: "Held", authors: [] };
    vi.spyOn(webHome, "rawProject").mockImplementation(async (id) => {
      if (id === "broken") throw new Error("cannot be read");
      if (id === "odd") return { title: "Odd", research: { sources: "none" } };
      return { title: "Tides", research: { sources: [source] } };
    });
    expect(await folderSourcesResult(["good", "broken", "odd"])).toEqual({
      projects: [{ projectId: "good", projectTitle: "Tides", sources: [source] }],
      skipped: [{ projectId: "broken", title: "broken" }, { projectId: "odd", title: "Odd" }],
    });
  });
});
