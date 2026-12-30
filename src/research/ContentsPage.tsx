import { useMemo, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PagedSheet } from "../components/PagedSheet";
import { ReadDocument } from "../components/ReadDocument";
import { FootnoteRows } from "../editor/FootnoteArea";
import type { PageLayout } from "../editor/formatting";
import type { LayoutTraits } from "../layoutTraits";
import type { Project } from "../model";
import type { ContentsItem } from "../organization/contents";
import type { CitationPart } from "./citations";
import { pageRuns, useContentsPages } from "./contentsPages";
import type { PeekNote } from "./NotePeek.tsx";
import type { DocumentSettings } from "./types";

/** A line after the headings, for a list the files print: "Notes", "Bibliography" or "References". */
export type ContentsTail = { id: "notes" | "bibliography"; text: string };

/** H2: the headings of the text as a page of the document (the Bibliography page's sheet and desk). */
export function ContentsPage({ items, tail, type, layout, pageSettings, templateId, traits, revision, onGo, onGoBibliography, project, numbers, inline, peekNote, resolveAsset }: {
  items: ContentsItem[];
  tail: ContentsTail[];
  /** The project's document typography variables (`projectType`). */
  type: Record<string, string>;
  layout: PageLayout;
  pageSettings: DocumentSettings;
  templateId: string | undefined;
  traits?: LayoutTraits;
  /** Project id and revision. */
  revision: string;
  onGo: (item: ContentsItem) => void;
  onGoBibliography: () => void;
  /** The writing and what its notes show: the sheet the page numbers are counted on. */
  project: Project;
  numbers: Record<string, number>;
  inline?: Record<string, CitationPart[]>;
  /** A note's words, for the room it takes at the foot of its page. */
  peekNote: PeekNote;
  resolveAsset: (assetId: string) => Promise<string | null>;
}) {
  // Notes at the end take no room on the pages of the text.
  const notes = pageSettings.notes === "end" ? [] : Object.keys(numbers).flatMap((id) => {
    const note = peekNote(id);
    return note ? [{ id, number: note.number, text: "", citation: note.parts, sourced: false }] : [];
  });
  const { labels, due, noted, counted } = useContentsPages(project, items, JSON.stringify([inline ?? null, notes]));
  // Only rebuilt when the writing has changed: this is the whole manuscript.
  const measuring = useMemo(() => {
    if (!due) return null;
    const pages = pageRuns(project, !!traits?.titlePage);
    const sheet = (key: string, onPaginated: (surface: HTMLElement, pages: number) => void, children: ReactNode) => (
      <PagedSheet key={`${due}|${key}`} layout={layout} settings={pageSettings} templateId={templateId} traits={traits} contentKey={due} onPaginated={onPaginated} measuring={notes.length > 0}>
        {children}
      </PagedSheet>
    );
    return [
      // First, so the notes are measured before the writing is.
      notes.length > 0 && sheet("notes", (surface) => noted(due, surface),
        <FootnoteRows notes={notes} measuring editingId={null} onEdit={() => {}} onEditEnd={() => {}} />),
      ...pages.runs.map((run, index) => sheet(String(index), (surface, count) => counted(due, project, index, pages, surface, count),
        <ReadDocument content={{ type: "doc", content: run }} numbers={numbers} inline={inline} resolveAsset={resolveAsset} headingLevels="exact" />)),
    ];
  }, [due]);
  // Each line is its own block of the sheet, so a long list breaks across pages.
  const line = (key: string, name: ReactNode, page?: string) => (
    <div key={key} className="row gap-1 contents-line flush">
      {name}
      <span className="leader" />
      <span className="row-value">{page}</span>
    </div>
  );
  const link = (text: string, open: () => void) => <button type="button" onClick={open}>{text}</button>;
  return (
    <section className="bibliography-page is-page-view" aria-label="Contents" style={type as CSSProperties}>
      <PagedSheet
        layout={layout}
        settings={pageSettings}
        templateId={templateId}
        traits={traits}
        contentKey={`${revision}|${JSON.stringify([items, tail, type])}`}
        className="bibliography-entries"
      >
        <h1 className={traits?.headingLook === "apa" ? "is-apa" : undefined}>Contents</h1>
        {items.map((item) => {
          const name = link(item.text, () => onGo(item));
          const at = `${item.entryId}:${item.ordinal}`;
          return line(at, item.level === 2 ? <div className="indent">{name}</div> : name, labels[at]);
        })}
        {tail.map(({ id, text }) => line(id, id === "bibliography" ? link(text, onGoBibliography) : <span>{text}</span>))}
      </PagedSheet>
      {/* Outside the section, so the project's type is all it is given. */}
      {measuring && createPortal(<div className="offscreen" style={type as CSSProperties}>{measuring}</div>, document.body)}
    </section>
  );
}
