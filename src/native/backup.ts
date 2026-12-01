import { invoke } from "@tauri-apps/api/core";
import { desktop } from "../storage";

export type BackupItem = { path: string; madeAt: string };

// Browser preview stand-in: remembers the backups it "made" in memory.
const preview: (BackupItem & { id: string; folder: string })[] = [];

export async function backupNow(id: string, folder: string): Promise<string> {
  if (desktop) return invoke<string>("backup_now", { id, folder });
  const madeAt = new Date().toISOString();
  const path = `${folder.replace(/\/+$/, "")}/${id}-${madeAt.replace(/[:.]/g, "-")}.pwbackup`;
  preview.push({ id, folder, path, madeAt });
  return path;
}
export async function listBackups(id: string, folder: string): Promise<BackupItem[]> {
  if (desktop) return invoke<BackupItem[]>("list_backups", { id, folder });
  return preview
    .filter((b) => b.id === id && b.folder === folder)
    .map(({ path, madeAt }) => ({ path, madeAt }));
}
