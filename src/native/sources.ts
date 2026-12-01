import { invoke } from "@tauri-apps/api/core";
import { desktop } from "../storage";

export type FolderSources = { projectId: string; projectTitle: string; sources: unknown };

// Browser preview stand-in: sources come from what a spec or the preview supplies.
let preview: FolderSources[] = [];
/** Preview and tests only. */
export function seedPreviewSources(items: FolderSources[]) {
  preview = items.map((item) => ({ ...item }));
}

export async function folderSources(ids: string[]): Promise<FolderSources[]> {
  if (desktop) return invoke<FolderSources[]>("folder_sources", { ids });
  return preview.filter((item) => ids.includes(item.projectId));
}
