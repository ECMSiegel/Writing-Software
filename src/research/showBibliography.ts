import type { Project } from "../model";
import { projectLayout } from "../layoutTraits";

export function showBibliography(project: Project): boolean {
  return (
    projectLayout(project).listAlwaysShown ||
    (project.research?.sources.length ?? 0) > 0 ||
    (project.research?.footnotes ?? []).some((n) => n.sourceId)
  );
}
