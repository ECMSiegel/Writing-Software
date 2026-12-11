import { previewText } from "../components/scrollspy";
import type { Project } from "../model";
import { sourceSummary } from "../research/citationActions";
import { listTitle } from "../research/citationStyle";
import { showBibliography } from "../research/showBibliography";
import type { PaneContent } from "../split";

/** One Research, Comments or History row in the sidebar. */
export type SidebarCollectionRow = {
  id: string;
  title: string;
  detail?: string;
  depth?: 0 | 1;
  beside?: PaneContent;
};

/** The rows under the sidebar's Research, Comments and History headings. */
export function sidebarCollections(project: Project): {
  research: SidebarCollectionRow[];
  comments: SidebarCollectionRow[];
  history: SidebarCollectionRow[];
} {
  return {
    research: [
      ...(showBibliography(project)
        ? [{ id: "bibliography", title: listTitle(project.research) }]
        : []),
      ...(project.research?.sources ?? []).flatMap((s) => [
        { id: s.id, title: sourceSummary(s) },
        ...(s.pdf ? [{ id: `pdf:${s.id}`, title: s.pdf.name, depth: 1 as const, beside: { kind: "pdf" as const, sourceId: s.id } }] : []),
      ]),
      ...(project.research?.pdfs ?? []).map((pdf) => ({ id: `pdf:${pdf.id}`, title: pdf.name, beside: { kind: "pdf" as const, sourceId: pdf.id } })),
      ...(project.research?.notes ?? []).map((n) => ({
        id: n.id,
        title: previewText(n.text, 70) || "Research note",
        detail: n.kind,
      })),
    ],
    comments: (project.annotations ?? [])
      .filter((a) => !a.resolved)
      .map((a) => ({ id: a.id, title: a.text })),
    history: [],
  };
}
