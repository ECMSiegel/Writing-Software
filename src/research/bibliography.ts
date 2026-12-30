// Chicago 18 notes and bibliography style sorting rules:
// - Entry text and parts come from the existing citationParts(s, "bibliography") / manualBibliography exactly as in citations.ts.
// - "author": alphabetical by author/editor/title using Chicago author sort (localeCompare), following the Chicago citation guide.
// - "cited": in order of the first footnote reference marker that cites them in manuscript section order.
// - "type": grouped by source kind in sourceKinds order (only kinds that have entries), with author order inside each group.
// - Scope "cited": only sources cited in footnotes in the manuscript.
// - Scope "all": all sources in the project; with "cited" order, uncited sources follow the cited ones in author order.

import type { Project } from "../model";
import { bibliography, type CitationPart } from "./citations";
import { firstById, footnoteIdsInOrder } from "./noteForms";
import {
  sourceKinds,
  type DocumentSettings,
  type Source,
} from "./types";

export type BibliographyOrder = NonNullable<DocumentSettings["bibliographyOrder"]>;
export type BibliographyScope = NonNullable<DocumentSettings["bibliographyScope"]>;

export type BibliographyItem = {
  id: string;
  parts: CitationPart[];
  text: string;
  heading?: true;
};

export const SOURCE_KIND_HEADINGS: Record<Source["kind"], string> = {
  book: "Books",
  journal: "Journal articles",
  website: "Websites",
  chapter: "Book chapters",
  thesis: "Theses and dissertations",
  report: "Reports",
  conference: "Conference works",
  newspaper: "Newspaper articles",
  interview: "Interviews",
  media: "Media",
  other: "Other sources",
};

/** Each kind's items under its heading, in sourceKinds order; a kind with none has no heading. */
export function groupByKind<T>(
  items: T[],
  kindOf: (item: T) => Source["kind"] | undefined,
  format: (ofKind: T[]) => BibliographyItem[],
): BibliographyItem[] {
  return sourceKinds.flatMap((kind) => {
    const ofKind = items.filter((item) => kindOf(item) === kind);
    if (ofKind.length === 0) return [];
    const heading = SOURCE_KIND_HEADINGS[kind];
    return [{ id: "heading:" + kind, text: heading, parts: [{ text: heading }], heading: true as const }, ...format(ofKind)];
  });
}

/**
 * Returns source IDs in order of the first footnote marker that cites them,
 * walking manuscript sections in project order.
 */
export function citedSourceOrder(
  project: Pick<Project, "order" | "entries" | "research">,
): string[] {
  const footnotes = firstById(project.research?.footnotes ?? []);
  const validSourceIds = new Set((project.research?.sources ?? []).map((s) => s.id));
  const seen = new Set<string>();
  const result: string[] = [];

  for (const fnId of footnoteIdsInOrder(project)) {
    const fn = footnotes.get(fnId);
    if (fn?.sourceId && validSourceIds.has(fn.sourceId) && !seen.has(fn.sourceId)) {
      seen.add(fn.sourceId);
      result.push(fn.sourceId);
    }
  }

  return result;
}

/** `entries`, one for each source and in author order, listed as the writer chose. */
export function arrangeSources(
  entries: BibliographyItem[],
  project: Pick<Project, "order" | "entries" | "research">,
  order: BibliographyOrder,
): BibliographyItem[] {
  if (order === "cited") {
    const byId = new Map(entries.map((item) => [item.id, item]));
    const cited = citedSourceOrder(project).flatMap((id) => byId.get(id) ?? []);
    const citedSet = new Set(cited);
    return [...cited, ...entries.filter((item) => !citedSet.has(item))];
  }
  if (order === "type") {
    const kindOf = new Map((project.research?.sources ?? []).map((s) => [s.id, s.kind]));
    return groupByKind(entries, (item) => kindOf.get(item.id), (ofKind) => ofKind);
  }
  return entries;
}

/**
 * Produces unified bibliography items for page view and all exports.
 */
export function bibliographyItems(
  project: Pick<Project, "order" | "entries" | "research">,
  settings?: Pick<DocumentSettings, "bibliographyOrder" | "bibliographyScope">,
): BibliographyItem[] {
  const order: BibliographyOrder = settings?.bibliographyOrder ?? "author";
  const scope: BibliographyScope = settings?.bibliographyScope ?? "cited";
  // A stored order this version does not know lists nothing.
  if (!["author", "cited", "type"].includes(order)) return [];

  const allSources = project.research?.sources ?? [];
  const sourceMap = new Map(allSources.map((s) => [s.id, s]));

  // Cited order, not the project's: works by one author tie, and a tie keeps the order of this list.
  const inScopeSources: Source[] =
    scope === "cited"
      ? citedSourceOrder(project).map((id) => sourceMap.get(id)!)
      : allSources;

  return arrangeSources(bibliography({ sources: inScopeSources, notes: [], footnotes: [] }), project, order);
}
