import { invoke } from "@tauri-apps/api/core";
import { desktop } from "../storage";
import type { Source } from "../research/types";

export type FolderSources = {
  projectId: string;
  projectTitle: string;
  sources: Source[];
};

/** A sibling project that could not be read; named by title, else by folder id. */
export type SkippedProject = { projectId: string; title: string };

export type FolderSourcesResult = {
  projects: FolderSources[];
  skipped: SkippedProject[];
};

// Browser preview stand-in: sources come from what a spec or the preview supplies.
let preview: FolderSources[] | null = null;
/** Preview and tests only. */
export function seedPreviewSources(items: FolderSources[]) {
  preview = items.map((item) => ({ ...item }));
}

/** Native answers an object; an older plain list still reads as "nothing skipped". */
export function readFolderSourcesResult(raw: unknown): FolderSourcesResult {
  if (Array.isArray(raw))
    return { projects: raw as FolderSources[], skipped: [] };
  const result = (raw ?? {}) as Partial<FolderSourcesResult>;
  return {
    projects: Array.isArray(result.projects) ? result.projects : [],
    skipped: Array.isArray(result.skipped) ? result.skipped : [],
  };
}

export async function folderSources(ids: string[]): Promise<FolderSources[]> {
  return (await folderSourcesResult(ids)).projects;
}

export async function folderSourcesResult(
  ids: string[],
): Promise<FolderSourcesResult> {
  if (desktop)
    return readFolderSourcesResult(await invoke("folder_sources", { ids }));
  const none: SkippedProject[] = [];
  if (preview)
    return {
      projects: preview.filter((item) => ids.includes(item.projectId)),
      skipped: none,
    };
  if (typeof localStorage === "undefined")
    return { projects: [], skipped: none };
  const skipped: SkippedProject[] = [];
  const projects = ids.flatMap((id) => {
    try {
      const project = JSON.parse(
        localStorage.getItem(`folio.preview.project.${id}`) ?? "null",
      ) as { title?: unknown; research?: { sources?: unknown } } | null;
      if (!project || typeof project !== "object") return [];
      if (
        project.research?.sources !== undefined &&
        !Array.isArray(project.research.sources)
      ) {
        skipped.push({
          projectId: id,
          title:
            typeof project.title === "string" && project.title
              ? project.title
              : id,
        });
        return [];
      }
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
      skipped.push({ projectId: id, title: id });
      return [];
    }
  });
  return { projects, skipped };
}
