import { useMemo, useRef, type MutableRefObject } from "react";
import type { Editor } from "@tiptap/react";
import type { Project } from "../model";
import type { ProjectSummary } from "../derived/projectIndex";
import type { FootnoteNote } from "../editor/FootnoteArea";
import type { BibliographyItem } from "../research/bibliography";
import type { CitationPart } from "../research/citations";
import { citationStyleOf, inlineParts, markKind, noteParts, referenceItems } from "../research/citationStyle";
import { apaInput } from "../research/apa/input";
import { useApaFormatted } from "../research/apa/useApaFormatted";
import type { ApaFormatted } from "../research/apa/types";
import type { PeekNote } from "../research/NotePeek.tsx";
import { insertFootnoteMarker } from "./citationInsert";
import { editsHeld, noteRefusedEdit } from "./saveGate";
import type { ProjectRider } from "../editor/projectRider";
import { resolveCitationContext, type CitationContext, type SectionReferences } from "../research/noteForms";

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

export function sameSectionReferences(previous: SectionReferences, next: SectionReferences): boolean {
  return !(next.length !== previous.length || next.some((s, i) => s.sectionId !== previous[i].sectionId ||
    s.ids.length !== previous[i].ids.length || s.ids.some((id, j) => id !== previous[i].ids[j])));
}

/** `previous` itself while nothing changed, so the memos downstream keep their result. */
export function keepPreviousSections(previous: SectionReferences, next: SectionReferences): SectionReferences {
  return sameSectionReferences(previous, next) ? previous : next;
}

export function useCitations({ project, projectSummary, destination, mode, editorRef, latestProject }: {
  project: Project | null;
  /** The project as of this instant (a change made a moment ago, before React re-renders, is already in it). */
  latestProject: MutableRefObject<Project | null>;
  projectSummary: ProjectSummary | null;
  destination: string;
  mode: "write" | "read";
  editorRef: MutableRefObject<Editor | null>;
}): {
  bibliography: BibliographyItem[];
  footnoteNumbers: Record<string, number>;
  /** APA: what each in-text citation marker shows (undefined in a Chicago project, where every marker is a numbered note). */
  inlineCitations: Record<string, CitationPart[]> | undefined;
  /** APA: the formatted paper, once the engine has answered for this project. */
  apa: ApaFormatted | undefined;
  citationContext: CitationContext;
  peekNote: PeekNote;
  insertFootnote: (id: string, rider: ProjectRider) => boolean;
  writerFootnotes: () => FootnoteNote[];
} {
  // APA: the engine formats the whole paper off the typing path; Chicago never builds an input.
  const isApa = citationStyleOf(project?.research) === "apa";
  const apaIn = useMemo(
    () => (isApa && project ? apaInput(project, project.documentSettings) : undefined),
    [isApa, project?.order, project?.entries, project?.research, project?.documentSettings?.bibliographyScope],
  );
  const formatted = useApaFormatted(apaIn);
  // The hook keeps its last result while the next one runs; it must not outlive a switch to another project.
  const owner = useRef<{ result?: ApaFormatted; projectId?: string }>({});
  if (formatted !== owner.current.result) owner.current = { result: formatted, projectId: project?.id };
  const apa = formatted && owner.current.projectId === project?.id ? formatted : undefined;
  // One list of sources for the page, the reader and the Research panel (the Chicago bibliography, or the APA
  // References); built only where it is shown so typing elsewhere does not rebuild it.
  const showsBibliography =
    destination === "bibliography" || destination === "research" || mode === "read";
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
  // The note a footnote number shows when the pointer rests on it: the same words the citation card and the exports print.
  const peekNote: PeekNote = (id) => {
    const note = project?.research?.footnotes.find((n) => n.id === id);
    const number = footnoteNumbers[id];
    return note && number ? { number, parts: noteParts(note, project!.research!, citationContext[id]?.form, citationContext[id]?.locator, apa) } : null;
  };
  const writerFootnotes = (): FootnoteNote[] => (project?.research?.footnotes ?? [])
    .filter((n) => footnoteNumbers[n.id])
    .map((n) => ({
      id: n.id,
      number: footnoteNumbers[n.id],
      text: n.text,
      citation: noteParts(n, project!.research!, citationContext[n.id]?.form, citationContext[n.id]?.locator, apa),
      editable: true,
      sourced: !!n.sourceId,
    }));
  return { bibliography, footnoteNumbers, inlineCitations, apa, citationContext, peekNote, insertFootnote, writerFootnotes };
}
