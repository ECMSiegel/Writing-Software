import { containerOf, type LibraryState } from "../library/folders";
import type { Project, Summary } from "../model";
import type {
  FolderSources as FolderSourceProject,
  SkippedProject,
} from "../native/sources";
import { reviewSourceImport } from "./sourceMerge";
import type { SourceDraft } from "./lookup";
import type { Source } from "./types";

export type FolderLibrary = {
  state: LibraryState;
  projects: Pick<Summary, "id">[];
};

export type FolderSourceChoice = {
  projectId: string;
  projectTitle: string;
  source: Source;
};

/** Other listed projects in the same direct folder; unfiled projects share the root. */
export function siblingProjectIds(
  library: FolderLibrary,
  projectId: string,
): string[] {
  const container = containerOf(library.state, projectId);
  return library.projects
    .filter(
      (project) =>
        project.id !== projectId &&
        containerOf(library.state, project.id) === container,
    )
    .map((project) => project.id);
}

function sourceDraft(source: Source): SourceDraft {
  return Object.fromEntries(
    Object.entries(source).filter(
      ([key]) => key !== "id" && key !== "pdf" && key !== "snapshot",
    ),
  ) as SourceDraft;
}

/** Only sources sourceMerge classifies as new are offered for copying. */
export function folderSourceCandidates(
  project: Pick<Project, "id" | "research">,
  others: FolderSourceProject[],
): FolderSourceChoice[] {
  const candidates = others.flatMap((other) =>
    other.projectId === project.id
      ? []
      : other.sources.map((source) => ({
          projectId: other.projectId,
          projectTitle: other.projectTitle,
          source,
        })),
  );
  const existing = project.research?.sources ?? [];
  const { newSources } = reviewSourceImport(
    candidates.map(({ source }) => sourceDraft(source)),
    existing,
  );
  const newIndexes = new Set(
    newSources.map(({ candidateIndex }) => candidateIndex),
  );
  return candidates.filter((_, index) => newIndexes.has(index));
}

/** Copies citation details only; asset ids belong to the source project's store. */
export function copyFolderSource(
  source: Source,
  newId: () => string = () => crypto.randomUUID(),
): Source {
  const copy = Object.fromEntries(
    Object.entries(source).filter(
      ([key]) => key !== "id" && key !== "pdf" && key !== "snapshot",
    ),
  ) as Omit<Source, "id" | "pdf" | "snapshot">;
  return { ...copy, id: newId() };
}

/** The one status line for projects that could not be read; null when none. */
export function skippedLine(skipped: SkippedProject[]): string | null {
  const names = skipped.map(({ title, projectId }) => title || projectId);
  return names.length ? `Could not read: ${names.join(", ")}` : null;
}
