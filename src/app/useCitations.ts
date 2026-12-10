import { useMemo, useRef, type MutableRefObject } from "react";
import type { Editor } from "@tiptap/react";
import type { Project } from "../model";
import type { ProjectSummary } from "../derived/projectIndex";
import type { FootnoteNote } from "../editor/FootnoteArea";
import { bibliographyItems, type BibliographyItem } from "../research/bibliography";
import { footnoteParts, footnoteText } from "../research/citations";
import type { PeekNote } from "../research/NotePeek.tsx";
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

export function useCitations({ project, projectSummary, destination, mode, editorRef }: {
  project: Project | null;
  projectSummary: ProjectSummary | null;
  destination: string;
  mode: "write" | "read";
  editorRef: MutableRefObject<Editor | null>;
}): {
  bibliography: BibliographyItem[];
  footnoteNumbers: Record<string, number>;
  citationContext: CitationContext;
  peekNote: PeekNote;
  insertFootnote: (id: string) => void;
  writerFootnotes: () => FootnoteNote[];
} {
  // One bibliography for the page, the reader and the Research panel; built
  // only where it is shown so typing elsewhere does not rebuild it.
  const showsBibliography =
    destination === "bibliography" || destination === "research" || mode === "read";
  const bibliography = useMemo(
    () =>
      project && showsBibliography
        ? bibliographyItems(project, project.documentSettings)
        : [],
    [project, showsBibliography],
  );
  const insertFootnote = (id: string) => {
    const editor = editorRef.current;
    if (!editor) return;
    // Focus now, not through chain().focus(): that waits a frame, and on a slow frame it would
    // pull focus out of the note field the writer is already typing in.
    editor.view.focus();
    editor.chain().insertContent({ type: "footnoteReference", attrs: { id } }).scrollIntoView().run();
  };
  const footnoteNumbers: Record<string, number> = useMemo(
    () => referenceNumbers(projectSummary?.referenceOrder ?? []),
    [projectSummary?.referenceOrder]);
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
    return note && number ? { number, parts: footnoteParts(note, project!.research!, citationContext[id]?.form, citationContext[id]?.locator) } : null;
  };
  const writerFootnotes = (): FootnoteNote[] => (project?.research?.footnotes ?? [])
    .filter((n) => footnoteNumbers[n.id])
    .map((n) => ({
      id: n.id,
      number: footnoteNumbers[n.id],
      text: n.text,
      citation: footnoteText(n, project!.research!, citationContext[n.id]?.form, citationContext[n.id]?.locator),
      editable: true,
      sourced: !!n.sourceId,
    }));
  return { bibliography, footnoteNumbers, citationContext, peekNote, insertFootnote, writerFootnotes };
}
