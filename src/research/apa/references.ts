// The order of the References list under APA. The engine gives the entries in APA order; this puts them in the
// order the writer chose (author, first citation, or kind). Manual full/short citations are never used.
import type { Project } from "../../model";
import { SOURCE_KIND_HEADINGS, citedSourceOrder, type BibliographyItem } from "../bibliography";
import { sourceKinds, type DocumentSettings } from "../types";
import type { ApaFormatted } from "./types";

export function orderReferences(
  project: Pick<Project, "order" | "entries" | "research">,
  settings: Pick<DocumentSettings, "bibliographyOrder" | "bibliographyScope"> | undefined,
  apa: ApaFormatted | undefined,
): BibliographyItem[] {
  const entries: BibliographyItem[] = apa?.references.map(({ id, parts, text }) => ({ id, parts, text })) ?? [];
  const order = settings?.bibliographyOrder ?? "author";
  if (order === "cited") {
    const byId = new Map(entries.map((item) => [item.id, item]));
    const cited = citedSourceOrder(project).flatMap((id) => byId.get(id) ?? []);
    const citedSet = new Set(cited);
    return [...cited, ...entries.filter((item) => !citedSet.has(item))];
  }
  if (order === "type") {
    const kindOf = new Map((project.research?.sources ?? []).map((s) => [s.id, s.kind]));
    return sourceKinds.flatMap((kind) => {
      const ofKind = entries.filter((item) => kindOf.get(item.id) === kind);
      if (ofKind.length === 0) return [];
      const heading = SOURCE_KIND_HEADINGS[kind];
      return [{ id: "heading:" + kind, text: heading, parts: [{ text: heading }], heading: true as const }, ...ofKind];
    });
  }
  return entries;
}
