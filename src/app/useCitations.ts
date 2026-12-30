import { useMemo, useRef, type MutableRefObject } from "react";
import type { Editor } from "@tiptap/react";
import type { Entry, Project } from "../model";
import type { ProjectSummary } from "../derived/projectIndex";
import type { FootnoteNote } from "../editor/FootnoteArea";
import type { BibliographyItem } from "../research/bibliography";
import type { CitationPart } from "../research/citations";
import { citationStyleOf, inlineParts, markKind, noteParts, referenceItems } from "../research/citationStyle";
import { apaInput } from "../research/apa/input";
import { emptyListText } from "../research/apa/references";
import { useApaFormatted } from "../research/apa/useApaFormatted";
import type { ApaFormatted, ApaInput } from "../research/apa/types";
import { fragmentApaInput, fragmentCitations } from "../research/fragmentCitations";
import type { PeekNote } from "../research/NotePeek.tsx";
import { insertFootnoteMarker } from "./citationInsert";
import { editsHeld, noteRefusedEdit } from "./saveGate";
import type { ProjectRider } from "../editor/projectRider";
import { firstById, resolveCitationContext, type CitationContext, type SectionReferences } from "../research/noteForms";

/** The footnote numbers a project shows: the first appearance order of its notes, counted from 1. */
export function referenceNumbers(order: string[]): Record<string, number> {
  return Object.fromEntries(order.map((id, index) => [id, index + 1]));
}

/** The reference ids of every section (not fragments), in project order. */
export function sectionReferenceList(project: Project | null, summary: ProjectSummary | null): SectionReferences {
  return project && summary
    ? project.order.flatMap((id) => project.entries.some((e) => e.id === id && e.kind === "section")
      ? [{ sectionId: id, ids: summary.entries.get(id)?.referenceOrder ?? [] }]
      : [])
    : [];
}

/** The reference ids of every fragment. */
export function fragmentReferenceList(project: Project | null, summary: ProjectSummary | null): SectionReferences {
  return project && summary
    ? project.entries.flatMap((e) => e.kind === "fragment" ? [{ sectionId: e.id, ids: summary.entries.get(e.id)?.referenceOrder ?? [] }] : [])
    : [];
}

export function sameSectionReferences(previous: SectionReferences, next: SectionReferences): boolean {
  return !(next.length !== previous.length || next.some((s, i) => s.sectionId !== previous[i].sectionId ||
    s.ids.length !== previous[i].ids.length || s.ids.some((id, j) => id !== previous[i].ids[j])));
}

/** `previous` itself while nothing changed, so the memos downstream keep their result. */
export function keepPreviousSections(previous: SectionReferences, next: SectionReferences): SectionReferences {
  return sameSectionReferences(previous, next) ? previous : next;
}

/** The engine's answer, never another project's: the hook keeps its last result while the next one runs. */
function useProjectApa(input: ApaInput | undefined, projectId: string | undefined): ApaFormatted | undefined {
  const formatted = useApaFormatted(input);
  const owner = useRef<{ result?: ApaFormatted; projectId?: string }>({});
  if (formatted !== owner.current.result) owner.current = { result: formatted, projectId };
  return formatted && owner.current.projectId === projectId ? formatted : undefined;
}

export function useCitations({ project, projectSummary, destination, editorRef, latestProject }: {
  project: Project | null;
  /** The project as of this instant (a change made a moment ago, before React re-renders, is already in it). */
  latestProject: MutableRefObject<Project | null>;
  projectSummary: ProjectSummary | null;
  destination: string;
  editorRef: MutableRefObject<Editor | null>;
}): {
  bibliography: BibliographyItem[];
  /** What stands there while `bibliography` has no entry. */
  bibliographyEmpty: string;
  footnoteNumbers: Record<string, number>;
  /** APA: what each in-text citation marker shows (undefined in a Chicago project, where every marker is a numbered note). */
  inlineCitations: Record<string, CitationPart[]> | undefined;
  citationContext: CitationContext;
  /** The same, with the notes of the fragments: for the citation card, which opens those too. */
  cardContext: CitationContext;
  peekNote: PeekNote;
  insertFootnote: (id: string, rider: ProjectRider) => boolean;
  /** What the editor of one entry shows: a section the manuscript's numbers, a fragment its own. */
  citationsIn: (entry: Entry) => {
    footnoteNumbers: Record<string, number>;
    inlineCitations: Record<string, CitationPart[]> | undefined;
    peekNote: PeekNote;
    footnotes: FootnoteNote[];
  };
} {
  // APA: the engine formats the whole paper off the typing path; Chicago never builds an input.
  const isApa = citationStyleOf(project?.research) === "apa";
  const apaIn = useMemo(
    () => (isApa && project ? apaInput(project, project.documentSettings) : undefined),
    [isApa, project?.order, project?.entries, project?.research, project?.documentSettings?.bibliographyScope],
  );
  const apa = useProjectApa(apaIn, project?.id);
  const fragmentsIn = useMemo(() => project ? fragmentApaInput(project) : undefined, [project?.entries, project?.research]);
  const fragmentsApa = useProjectApa(fragmentsIn, project?.id);
  // The list of sources for the Bibliography page (the Chicago bibliography, or the APA
  // References); built only where it is shown so typing elsewhere does not rebuild it.
  const showsBibliography = destination === "bibliography";
  const bibliography = useMemo(
    () =>
      project && showsBibliography
        ? referenceItems(project, project.documentSettings, apa)
        : [],
    [project, showsBibliography, apa],
  );
  const insertFootnote = (id: string, rider: ProjectRider) => {
    const editor = editorRef.current;
    if (!editor) return false;
    // The project would refuse the record, and the mark would stand in the text without one.
    if (editsHeld()) return noteRefusedEdit(), false;
    // Focus now, not through chain().focus(): that waits a frame, and on a slow frame it would
    // pull focus out of the note field the writer is already typing in.
    editor.view.focus();
    // The record is not in the project yet: its kind is read off what the rider is about to write.
    const research = latestProject.current && rider.amend(latestProject.current, (pos) => pos).research;
    const inline = !!research && markKind(research.footnotes.find((n) => n.id === id), research) === "inline";
    return insertFootnoteMarker(editor, id, inline, rider);
  };
  // Only notes take a number: under APA an in-text citation is drawn as the citation itself.
  const noteResearch = isApa ? project?.research : undefined;
  const footnoteNumbers: Record<string, number> = useMemo(() => {
    const order = projectSummary?.referenceOrder ?? [];
    if (!noteResearch) return referenceNumbers(order);
    const notes = new Map(noteResearch.footnotes.map((n) => [n.id, n]));
    return referenceNumbers(order.filter((id) => markKind(notes.get(id), noteResearch) === "note"));
  }, [projectSummary?.referenceOrder, noteResearch]);
  const inlineCitations = useMemo(() => {
    if (!noteResearch) return undefined;
    const notes = new Map(noteResearch.footnotes.map((n) => [n.id, n]));
    const parts: Record<string, CitationPart[]> = {};
    for (const id of projectSummary?.referenceOrder ?? [])
      if (markKind(notes.get(id), noteResearch) === "inline") parts[id] = inlineParts(id, apa) ?? inlineParts(id)!;
    return parts;
  }, [projectSummary?.referenceOrder, noteResearch, apa]);
  // Reuse the previous per-section reference list while it is unchanged, so
  // typing does not recompute the citation context.
  const sectionRefs = useRef<SectionReferences>([]);
  const citationSections = useMemo(() => {
    sectionRefs.current = keepPreviousSections(sectionRefs.current, sectionReferenceList(project, projectSummary));
    return sectionRefs.current;
  }, [project, projectSummary]);
  const citationContext = useMemo(() => project
    ? resolveCitationContext({ order: project.order, entries: project.entries, research: project.research }, citationSections)
    : {}, [citationSections, project?.research]);
  const fragmentRefs = useRef<SectionReferences>([]);
  fragmentRefs.current = keepPreviousSections(fragmentRefs.current, fragmentReferenceList(project, projectSummary));
  const fragments = useMemo(
    () => fragmentCitations(fragmentRefs.current, project?.research, fragmentsApa),
    [fragmentRefs.current, project?.research, fragmentsApa],
  );
  const cardContext = useMemo(
    () => Object.assign({}, ...Object.values(fragments).map((f) => f.context), citationContext) as CitationContext,
    [fragments, citationContext],
  );
  const research = project?.research;
  const notes = useMemo(() => firstById(research?.footnotes ?? []), [research]);
  const sources = useMemo(() => firstById(research?.sources ?? []), [research]);
  // The note a footnote number shows when the pointer rests on it: the same words the citation card and the exports print.
  const peekIn = (numbers: Record<string, number>, context: CitationContext, answer?: ApaFormatted): PeekNote => (id) => {
    const note = notes.get(id);
    const number = numbers[id];
    if (!note || !number) return null;
    // Its own source only, so that `noteParts` does not look through all of them for every note.
    const source = sources.get(note.sourceId!);
    return { number, parts: noteParts(note, { ...research!, sources: source ? [source] : [] }, context[id]?.form, context[id]?.locator, answer) };
  };
  const listed = (peek: PeekNote) => (research?.footnotes ?? []).flatMap((n): FootnoteNote[] => {
    const shown = peek(n.id);
    return shown ? [{ id: n.id, number: shown.number, text: n.text, citation: shown.parts, sourced: !!n.sourceId }] : [];
  });
  // Every note of the manuscript, kept until something it is made of changes: a letter typed in the text is none of these.
  const peekNote = useMemo(() => peekIn(footnoteNumbers, citationContext, apa), [research, footnoteNumbers, citationContext, apa]);
  const footnotes = useMemo(() => listed(peekNote), [peekNote]);
  const citationsIn = (entry: Entry) => {
    const own = entry.kind === "fragment" ? fragments[entry.id] : undefined;
    if (!own) return { footnoteNumbers, inlineCitations, peekNote, footnotes };
    const peek = peekIn(own.numbers, own.context, fragmentsApa);
    return { footnoteNumbers: own.numbers, inlineCitations: own.inline, peekNote: peek, footnotes: listed(peek) };
  };
  return { bibliography, bibliographyEmpty: emptyListText(apaIn, apa), footnoteNumbers, inlineCitations, citationContext, cardContext, peekNote, insertFootnote, citationsIn };
}
