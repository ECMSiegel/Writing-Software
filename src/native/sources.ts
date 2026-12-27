import { invoke } from "@tauri-apps/api/core";
import { desktop } from "../storage";
import { home } from "../storeHomes/home";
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

export async function folderSourcesResult(
  ids: string[],
): Promise<FolderSourcesResult> {
  if (desktop) return invoke<FolderSourcesResult>("folder_sources", { ids });
  const skipped: SkippedProject[] = [];
  const projects: FolderSources[] = [];
  for (const id of ids) {
    try {
      const project = (await home().rawProject(id)) as { title?: unknown; research?: { sources?: unknown } } | null;
      if (!project || typeof project !== "object") continue;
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
        continue;
      }
      projects.push({
        projectId: id,
        projectTitle: typeof project.title === "string" ? project.title : "",
        sources: Array.isArray(project.research?.sources)
          ? project.research.sources
          : [],
      });
    } catch {
      skipped.push({ projectId: id, title: id });
    }
  }
  return { projects, skipped };
}
