import { home } from "../storeHomes/home";
import { writePreviewItems } from "../storeHomes/previewHome";

/** `revision` is filled by the web home only. */
export type TrashItem = { id: string; title: string; deletedAt: string; wordCount: number; revision?: number };

/** `unreadable`: how many more deleted projects the Mac could not read. They stay where they are. */
export type TrashListing = { items: TrashItem[]; unreadable: number };

/** Set aside a project and immediately record its deletion date. */
export async function setAsideProject(id: string): Promise<boolean> {
  return home().setAside(id);
}
/** Preview and tests only: replace the in-memory trash. */
export function seedPreviewTrash(items: TrashItem[]) {
  writePreviewItems(items);
}

export async function listTrash(): Promise<TrashListing> {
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
