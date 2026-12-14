import type { RefObject } from "react";
import type { DocumentSettings } from "../research/types";
import {
  FootnoteBlock,
  FootnoteRows,
  noteAreaLabel,
  type FootnoteNote,
} from "./FootnoteArea";
import type { PageLayout, paperGeometry } from "./formatting";
import type { FootnotePlan } from "./useFootnoteLayout";

/** The section's note areas: under the text in continuous view, per page and at the end in Page view. */
export function SectionNotes({
  mode,
  notes,
  numberedNotes,
  documentSettings,
  editingNote,
  setEditingNote,
  onFootnoteTextChange,
  onFootnote,
  deleteEmptyNote,
  footnoteMeasure,
  endNotes,
  geometry,
  footnotePlan,
}: {
  mode: PageLayout["mode"];
  notes: FootnoteNote[];
  numberedNotes: FootnoteNote[];
  documentSettings?: Partial<DocumentSettings>;
  editingNote: string | null;
  setEditingNote: (id: string | null) => void;
  onFootnoteTextChange?: (id: string, text: string) => void;
  onFootnote?: (id: string) => void;
  deleteEmptyNote: (id: string) => void;
  footnoteMeasure: RefObject<HTMLDivElement | null>;
  endNotes: FootnotePlan["end"];
  geometry: ReturnType<typeof paperGeometry>;
  footnotePlan: FootnotePlan | null | undefined;
}) {
  return (
    <>
      {notes.length > 0 && mode === "continuous" && (
        <FootnoteBlock
          className="footnote-area"
          label={noteAreaLabel(documentSettings?.notes ?? "foot")}
          notes={numberedNotes}
          editingId={editingNote}
          onEdit={setEditingNote}
          onEditEnd={() => setEditingNote(null)}
          onTextChange={onFootnoteTextChange}
          onSourceDetails={onFootnote}
          onDeleteEmpty={deleteEmptyNote}
        />
      )}
      {notes.length > 0 && mode === "pages" && (
        <div
          className="footnote-measure"
          aria-hidden="true"
          ref={footnoteMeasure}
        >
          <FootnoteRows
            notes={notes}
            measuring
            editingId={editingNote}
            onEdit={setEditingNote}
            onEditEnd={() => setEditingNote(null)}
          />
        </div>
      )}
      {mode === "pages" && endNotes && (
        <FootnoteBlock
          className="page-endnotes"
          label="Endnotes"
          style={{
            left: geometry.margin,
            top: endNotes.top,
            width: geometry.contentWidth,
          }}
          notes={numberedNotes}
          editingId={editingNote}
          onEdit={setEditingNote}
          onEditEnd={() => setEditingNote(null)}
          onTextChange={onFootnoteTextChange}
          onSourceDetails={onFootnote}
          onDeleteEmpty={deleteEmptyNote}
        />
      )}
      {mode === "pages" &&
        documentSettings?.notes !== "end" &&
        footnotePlan?.pages.map((group) => {
          const groupNotes = group.ids.flatMap((id) =>
            numberedNotes.filter((note) => note.id === id),
          );
          if (!groupNotes.length) return null;
          return (
            <FootnoteBlock
              key={group.page}
              className="page-footnotes"
              label={`${noteAreaLabel(documentSettings?.notes ?? "foot")}, page ${group.page + 1}`}
              style={{
                left: geometry.margin,
                top:
                  group.page * (geometry.height + geometry.gap) +
                  geometry.margin +
                  geometry.contentHeight -
                  (footnotePlan.reserves[group.page] ?? 0) +
                  8,
                width: geometry.contentWidth,
              }}
              notes={groupNotes}
              editingId={editingNote}
              onEdit={setEditingNote}
              onEditEnd={() => setEditingNote(null)}
              onTextChange={onFootnoteTextChange}
              onSourceDetails={onFootnote}
              onDeleteEmpty={deleteEmptyNote}
            />
          );
        })}
    </>
  );
}
