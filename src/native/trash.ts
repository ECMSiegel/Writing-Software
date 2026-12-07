import { invoke } from "@tauri-apps/api/core";
import { desktop, storage } from "../storage";
import { projectCounts } from "../projectCounts";
import type { Project } from "../model";

export type TrashItem = { id: string; title: string; deletedAt: string; wordCount: number };

// Browser preview stand-in: an in-memory list (the preview never really deletes projects).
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
function writePreviewItems(items: TrashItem[]) {
  preview = items.map((item) => ({ ...item }));
  try { previewStorage()?.setItem(PREVIEW_TRASH_KEY, JSON.stringify(preview)); } catch { /* in-memory preview remains usable */ }
}

/** Browser preview only: move the project and its recovery history into separate localStorage keys. */
export function setAsidePreviewProject(id: string): void {
  if (desktop) throw new Error("Preview set-aside is only available in the browser preview.");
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

/** Set aside a project and immediately record its deletion date in native storage. */
export async function setAsideProject(id: string): Promise<boolean> {
  if (!desktop) {
    setAsidePreviewProject(id);
    return true;
  }
  await storage.delete(id);
  try {
    await invoke("trash_mark", { id });
    return true;
  } catch {
    // The set-aside already succeeded. Older folders use their modified time as a fallback.
    return false;
  }
}
/** Preview and tests only: replace the in-memory trash. */
export function seedPreviewTrash(items: TrashItem[]) {
  writePreviewItems(items);
}

export async function listTrash(): Promise<TrashItem[]> {
  if (desktop) return invoke<TrashItem[]>("list_trash");
  return previewItems();
}
export async function restoreProject(id: string): Promise<void> {
  if (desktop) return invoke("restore_project", { id });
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
}
export async function trashNow(id: string): Promise<void> {
  if (desktop) return invoke("trash_now", { id });
  if (previewStorage()?.getItem(previewProjectKey(id)))
    throw new Error("The Mac's Trash is only available in the Writing Software app.");
  writePreviewItems(previewItems().filter((item) => item.id !== id));
}
/** Hands set-aside projects older than `days` days to the Mac's Trash; returns how many. */
export async function sweepTrash(days: number): Promise<number> {
  if (desktop) return invoke<number>("sweep_trash", { days });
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
}
