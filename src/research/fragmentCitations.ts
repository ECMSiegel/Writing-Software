// What a fragment shows of its citations and notes. It is not part of the paper: its notes count from 1 in it alone,
// and nothing in it changes a number, a citation or the list of sources of the manuscript.
import type { Project } from "../model";
import { apaInput } from "./apa/input";
import type { ApaFormatted, ApaInput } from "./apa/types";
import type { CitationPart } from "./citations";
import { citationStyleOf, inlineParts, markKind } from "./citationStyle";
import { firstById, resolveCitationContext, type CitationContext, type SectionReferences } from "./noteForms";
import type { ResearchData } from "./types";

export type FragmentCitations = {
  numbers: Record<string, number>;
  /** APA: what each in-text citation shows (undefined for any other style). */
  inline: Record<string, CitationPart[]> | undefined;
  context: CitationContext;
};

/** The fragments as sections of a project without a manuscript. */
export function fragmentsAlone<T extends Pick<Project, "entries" | "research">>(project: T) {
  const entries = project.entries.filter((e) => e.kind === "fragment").map((e) => ({ ...e, kind: "section" as const }));
  return { order: entries.map((e) => e.id), entries, research: project.research };
}

/**
 * The fragments' own question to the APA engine; undefined when they cite nothing. Never asked together with the
 * paper's: a work cited only in a fragment would there turn another's "2010" into "2010a".
 */
export function fragmentApaInput(project: Pick<Project, "entries" | "research">): ApaInput | undefined {
  if (citationStyleOf(project.research) !== "apa") return undefined;
  const input = apaInput(fragmentsAlone(project));
  return input.clusters.length || input.noteCites.length ? input : undefined;
}

/** Each fragment's numbers, citations and note forms, by the fragment's id. */
export function fragmentCitations(refs: SectionReferences, research?: ResearchData, apa?: ApaFormatted): Record<string, FragmentCitations> {
  const notes = new Map((research?.footnotes ?? []).map((n) => [n.id, n]));
  const byId = firstById(research?.footnotes ?? []); // once for all of them
  const isInline = (id: string) => markKind(notes.get(id), research) === "inline";
  return Object.fromEntries(refs.map(({ sectionId, ids: all }) => {
    const ids = [...new Set(all)];
    return [sectionId, {
      numbers: Object.fromEntries(ids.filter((id) => !isInline(id)).map((id, index) => [id, index + 1])),
      inline: citationStyleOf(research) === "apa"
        ? Object.fromEntries(ids.filter(isInline).map((id) => [id, inlineParts(id, apa) ?? inlineParts(id)!]))
        : undefined,
      context: resolveCitationContext({ order: [], entries: [], research }, [{ sectionId, ids }], byId),
    }];
  }));
}
