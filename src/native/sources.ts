import { invoke } from "@tauri-apps/api/core";
import { desktop } from "../storage";
import type { Source } from "../research/types";

export type FolderSources = {
  projectId: string;
  projectTitle: string;
  sources: Source[];
};

// Browser preview stand-in: sources come from what a spec or the preview supplies.
let preview: FolderSources[] | null = null;
/** Preview and tests only. */
export function seedPreviewSources(items: FolderSources[]) {
  preview = items.map((item) => ({ ...item }));
}

export async function folderSources(ids: string[]): Promise<FolderSources[]> {
  if (desktop) return invoke<FolderSources[]>("folder_sources", { ids });
  if (preview) return preview.filter((item) => ids.includes(item.projectId));
  if (typeof localStorage === "undefined") return [];
  return ids.flatMap((id) => {
    try {
      const project = JSON.parse(
        localStorage.getItem(`folio.preview.project.${id}`) ?? "null",
      ) as { title?: unknown; research?: { sources?: unknown } } | null;
      if (!project || typeof project !== "object") return [];
      return [
        {
          projectId: id,
          projectTitle: typeof project.title === "string" ? project.title : "",
          sources: Array.isArray(project.research?.sources)
            ? project.research.sources
            : [],
        },
      ];
    } catch {
      return [];
    }
  });
}
