import { type Project, type Version, validateProject } from "../model";
import { prefix, requireBrowserAssets } from "../storage";
import { projectCounts } from "../projectCounts";
import { browserAssetStore, isAssetId } from "../assets/assets";
import type { PendingAsset } from "../assets/types";
import type { PendingPdf } from "../assets/pdf";
import type { TrashItem } from "../native/trash";
import { lacking, neededFiles } from "../carry/neededFiles";
import type { StoreHome, StoredFile } from "./types";

// The browser preview: our test home. localStorage keys folio.preview.*, pictures and PDFs in IndexedDB.
function read<T>(key: string, fallback: T): T {
  const data = localStorage.getItem(prefix + key);
  return data ? (JSON.parse(data) as T) : fallback;
}
function write(key: string, value: unknown) {
  localStorage.setItem(prefix + key, JSON.stringify(value));
}

/** The browser's asset store checks a row by its kind, so try the likely one first. */
async function storedFile(projectId: string, id: string, want?: "pdf"): Promise<StoredFile | null> {
  const picture = () => browserAssetStore.get(projectId, id);
  const pdf = () => browserAssetStore.getPdf(projectId, id);
  const [first, second] = want === "pdf" ? [pdf, picture] : [picture, pdf];
  let row: PendingAsset | PendingPdf | null;
  try {
    row = await first();
  } catch (complaint) {
    try {
      row = await second();
    } catch {
      throw complaint;
    }
  }
  return row && { bytes: row.bytes, meta: row.meta, recorded: true };
}

// Recently deleted stand-in: an in-memory list (the preview never really deletes projects).
let preview: TrashItem[] = [];
const PREVIEW_TRASH_KEY = "folio.preview.trash";
const previewStorage = (): Storage | null => {
  try {
    if (typeof localStorage === "undefined" || typeof localStorage.getItem !== "function") return null;
    return localStorage;
  }
  catch { return null; }
};
const previewProjectKey = (id: string) => `folio.preview.trash.project.${id}`;
const previewMoves = (id: string) => [
  [`folio.preview.project.${id}`, previewProjectKey(id)],
  [`folio.preview.history.${id}`, `folio.preview.trash.history.${id}`],
  [`folio.preview.snapshots.${id}`, `folio.preview.trash.snapshots.${id}`],
] as const;
const previewItems = (): TrashItem[] => {
  try {
    const saved = previewStorage()?.getItem(PREVIEW_TRASH_KEY);
    return saved ? (JSON.parse(saved) as TrashItem[]) : preview.map((item) => ({ ...item }));
  } catch {
    return preview.map((item) => ({ ...item }));
  }
};
export function writePreviewItems(items: TrashItem[]) {
  preview = items.map((item) => ({ ...item }));
  try { previewStorage()?.setItem(PREVIEW_TRASH_KEY, JSON.stringify(preview)); } catch { /* in-memory preview remains usable */ }
}

/** Moves the project and its recovery history into separate localStorage keys. */
export function setAsidePreview(id: string): void {
  const store = previewStorage();
  if (!store) throw new Error("Browser storage is unavailable; nothing was moved to Recently deleted.");
  const moves = previewMoves(id);
  const source = store.getItem(moves[0][0]);
  if (!source) throw new Error("Project was not found; nothing was moved to Recently deleted.");
  const project = JSON.parse(source) as Project;
  const now = new Date().toISOString();
  const values = moves.map(([from]) => store.getItem(from));
  const written: string[] = [];
  try {
    moves.forEach(([, to], index) => {
      if (values[index] !== null) { store.setItem(to, values[index]!); written.push(to); }
    });
  } catch (error) {
    written.forEach((key) => store.removeItem(key));
    throw error;
  }
  moves.forEach(([from], index) => { if (values[index] !== null) store.removeItem(from); });
  const counts = projectCounts(project);
  writePreviewItems([
    ...previewItems().filter((item) => item.id !== id),
    { id, title: project.title, deletedAt: now, wordCount: counts.wordCount ?? 0 },
  ]);
}

export const previewHome: StoreHome = {
  kind: "preview",
  async readLibrary() {
    return read<unknown | null>("library", null);
  },
  async writeLibrary(state) {
    write("library", state);
  },
  async list() {
    const projects = Object.keys(localStorage)
      .filter((k) => k.startsWith(prefix + "project."))
      .map((k) => JSON.parse(localStorage.getItem(k)!) as Project)
      .map((project) => ({
        id: project.id,
        title: project.title,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        ...projectCounts(project),
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { projects, damaged: [] };
  },
  async loadRaw(id) {
    return read<Project | null>("project." + id, null);
  },
  async rawProject(id) {
    if (typeof localStorage === "undefined") return null;
    return JSON.parse(localStorage.getItem(`folio.preview.project.${id}`) ?? "null");
  },
  adoptBase() {},
  async save(change) {
    const { header, entries } = change;
    // Browser preview keeps one whole-project blob; only the desktop app stores entries separately.
    const old = read<Project | null>("project." + header.id, null);
    const byId = new Map(old?.entries.map((e) => [e.id, e]));
    for (const e of entries) byId.set(e.id, e);
    const { entryIds, ...rest } = header;
    const project = { ...rest, entries: entryIds.map((id) => byId.get(id)!) };
    validateProject(project);
    if (
      old &&
      (old.revision > project.revision ||
        (old.revision === project.revision &&
          JSON.stringify(old) !== JSON.stringify(project)))
    )
      throw new Error("Conflicting revision. Recovery journal retained.");
    await requireBrowserAssets(project);
    if (old && old.revision < project.revision) {
      const history = read<Project[]>("history." + project.id, []);
      write("history." + project.id, [old, ...history].slice(0, 100));
    }
    write("project." + project.id, project);
  },
  async delete(id) {
    for (const k of ["project.", "history.", "snapshots."])
      localStorage.removeItem(prefix + k + id);
  },
  async snapshot(id, name) {
    const project = await this.loadRaw(id);
    validateProject(project);
    const key = await this.snapshotStored(id, name, project);
    // A test holds the finished copy here, as a slow disk would. No app or website keeps its projects in this home.
    await (globalThis as { __previewSnapshotHold?: Promise<void> }).__previewSnapshotHold;
    return key;
  },
  async snapshotStored(id, name, stored) {
    const key = crypto.randomUUID();
    write("snapshots." + id, [
      { id: key, name, createdAt: new Date().toISOString(), project: stored },
      ...read<(Version & { project: Project })[]>("snapshots." + id, []),
    ]);
    return key;
  },
  async versions(id, history) {
    if (history)
      return read<Project[]>("history." + id, []).map((p) => ({
        id: String(p.revision),
        name: "Automatic recovery",
        createdAt: p.updatedAt,
      }));
    return read<Version[]>("snapshots." + id, []);
  },
  async version(id, key, history) {
    const p = history
      ? read<Project[]>("history." + id, []).find(
          (p) => String(p.revision) === key,
        )
      : read<(Version & { project: Project })[]>("snapshots." + id, []).find(
          (v) => v.id === key,
        )?.project;
    if (!p) throw new Error("Version not found");
    return p;
  },
  async path() {
    return "Browser preview storage -- use the desktop app for SQLite and portable files.";
  },
  async flushMirrors() {},
  async stageAssets(projectId, assets) {
    for (const asset of assets) {
      if (asset.meta.mime === "application/pdf")
        await browserAssetStore.putPdf(projectId, asset as PendingPdf);
      else await browserAssetStore.put(projectId, asset as PendingAsset);
    }
    return assets.map((a) => a.meta);
  },
  async readAsset(projectId, id, want) {
    if (!isAssetId(id)) throw new Error("Invalid image identifier");
    return storedFile(projectId, id, want);
  },
  async assetMeta(projectId, id) {
    return (await storedFile(projectId, id))?.meta ?? null;
  },
  async createProject(project, assets) {
    const existing = read<Project | null>("project." + project.id, null);
    if (existing) {
      throw new Error(
        "A project with this identity already exists; nothing was replaced.",
      );
    }
    await this.stageAssets(project.id, assets);
    await requireBrowserAssets(project);
    write("project." + project.id, project);
  },
  // ---- import-complete (card O9): new projects only; a failure takes back what this call wrote ----
  async importComplete(bundle) {
    const { mode, project, versions, files } = bundle;
    if (mode.kind !== "create") throw new Error("Replacing is not offered in the browser preview.");
    validateProject(structuredClone(project));
    if (read("project." + project.id, null))
      throw new Error("A project with this identity already exists; nothing was replaced.");
    const absent = neededFiles(bundle);
    if (absent.length) throw new Error(lacking(absent));
    try {
      await this.stageAssets(project.id, files);
      write("snapshots." + project.id,
        versions.map(({ key, name, createdAt, project: old }) => ({ id: key, name, createdAt, project: old })));
      // Last: the project is in the list only once everything of it is there.
      write("project." + project.id, project);
    } catch (e) {
      await browserAssetStore.removeProject(project.id);
      for (const kind of ["snapshots.", "project."]) localStorage.removeItem(prefix + kind + project.id);
      throw e;
    }
    return { revision: project.revision };
  },
  async keepRecoveryCopy(copy) {
    const key = `${prefix}recovery-aside.${copy.projectId}.${copy.keptAt}.${crypto.randomUUID()}`;
    const text = JSON.stringify(copy);
    localStorage.setItem(key, text);
    if (localStorage.getItem(key) !== text) {
      localStorage.removeItem(key);
      throw new Error("The recovery copy did not read back the same as what was written.");
    }
    return key;
  },
  async setAside(id) {
    setAsidePreview(id);
    return true;
  },
  async listAside() {
    return previewItems();
  },
  async restoreAside(id) {
    const store = previewStorage();
    const moves = previewMoves(id);
    const values = moves.map(([, to]) => store?.getItem(to) ?? null);
    if (values[0] !== null) {
      if (store?.getItem(moves[0][0])) throw new Error("A live project with this identity already exists; nothing was restored.");
      const written: string[] = [];
      try {
        moves.forEach(([from], index) => {
          if (values[index] !== null) { store!.setItem(from, values[index]!); written.push(from); }
        });
      } catch (error) {
        written.forEach((key) => store!.removeItem(key));
        throw error;
      }
      moves.forEach(([, to], index) => { if (values[index] !== null) store!.removeItem(to); });
    }
    writePreviewItems(previewItems().filter((item) => item.id !== id));
  },
  async purgeAside(id) {
    if (previewStorage()?.getItem(previewProjectKey(id)))
      throw new Error("The Mac's Trash is only available in the Writing Software app.");
    writePreviewItems(previewItems().filter((item) => item.id !== id));
  },
  async sweepAside(days) {
    if (days === 0) return 0;
    const cutoff = Date.now() - days * 86_400_000;
    const current = previewItems();
    const store = previewStorage();
    const keep = current.filter((item) =>
      store?.getItem(previewProjectKey(item.id)) || Date.parse(item.deletedAt) >= cutoff,
    );
    const removed = current.length - keep.length;
    writePreviewItems(keep);
    return removed;
  },
};
