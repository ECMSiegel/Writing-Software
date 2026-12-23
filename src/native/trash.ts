import { desktop } from "../storage";
import { home } from "../storeHomes/home";
import { setAsidePreview, writePreviewItems } from "../storeHomes/previewHome";

/** `revision` is filled by the web home only. */
export type TrashItem = { id: string; title: string; deletedAt: string; wordCount: number; revision?: number };

/** Browser preview only: move the project and its recovery history into separate localStorage keys. */
export function setAsidePreviewProject(id: string): void {
  if (desktop) throw new Error("Preview set-aside is only available in the browser preview.");
  setAsidePreview(id);
}

/** Set aside a project and immediately record its deletion date. */
export async function setAsideProject(id: string): Promise<boolean> {
  return home().setAside(id);
}
/** Preview and tests only: replace the in-memory trash. */
export function seedPreviewTrash(items: TrashItem[]) {
  writePreviewItems(items);
}

export async function listTrash(): Promise<TrashItem[]> {
  return home().listAside();
}
export async function restoreProject(id: string): Promise<void> {
  return home().restoreAside(id);
}
export async function trashNow(id: string): Promise<void> {
  return home().purgeAside(id);
}
/** Hands set-aside projects older than `days` days to the Mac's Trash; returns how many. */
export async function sweepTrash(days: number): Promise<number> {
  return home().sweepAside(days);
}
