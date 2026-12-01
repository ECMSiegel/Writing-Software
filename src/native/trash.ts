import { invoke } from "@tauri-apps/api/core";
import { desktop } from "../storage";

export type TrashItem = { id: string; title: string; deletedAt: string; wordCount: number };

// Browser preview stand-in: an in-memory list (the preview never really deletes projects).
let preview: TrashItem[] = [];
/** Preview and tests only: replace the in-memory trash. */
export function seedPreviewTrash(items: TrashItem[]) {
  preview = items.map((item) => ({ ...item }));
}

export async function listTrash(): Promise<TrashItem[]> {
  if (desktop) return invoke<TrashItem[]>("list_trash");
  return preview.map((item) => ({ ...item }));
}
export async function restoreProject(id: string): Promise<void> {
  if (desktop) return invoke("restore_project", { id });
  preview = preview.filter((item) => item.id !== id);
}
export async function trashNow(id: string): Promise<void> {
  if (desktop) return invoke("trash_now", { id });
  preview = preview.filter((item) => item.id !== id);
}
/** Hands set-aside projects older than `days` days to the Mac's Trash; returns how many. */
export async function sweepTrash(days: number): Promise<number> {
  if (desktop) return invoke<number>("sweep_trash", { days });
  const cutoff = Date.now() - days * 86_400_000;
  const keep = preview.filter((item) => Date.parse(item.deletedAt) >= cutoff);
  const removed = preview.length - keep.length;
  preview = keep;
  return removed;
}
