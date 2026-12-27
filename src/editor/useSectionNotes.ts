import type { Editor } from "@tiptap/react";
import { closeHistory } from "@tiptap/pm/history";
import { useEffect, useRef, useState, type RefObject } from "react";
import type { CitationPart } from "../research/citations";
import type { DocumentSettings } from "../research/types";
import type { FootnoteNote } from "./FootnoteArea";
import type { PageLayout, paperGeometry } from "./formatting";
import { useFootnoteLayout } from "./useFootnoteLayout";

/** The notes of the sections that have left the page. Redo may put one into a section drawn again: it is no new note there. */
const notesSeen = new Set<string>();

/** The section's notes: which are referenced, how they are numbered and laid out, and which one is being edited. */
export function useSectionNotes({
  editor,
  itemId,
  inlineCitations,
  footnotes,
  restartPerSection,
  layout,
  geometry,
  documentSettings,
  paperRef,
  onFootnoteDelete,
  pages,
}: {
  editor: Editor | null;
  itemId: string;
  inlineCitations?: Record<string, CitationPart[]>;
  footnotes?: FootnoteNote[];
  restartPerSection: boolean;
  layout: PageLayout;
  geometry: ReturnType<typeof paperGeometry>;
  documentSettings?: Partial<DocumentSettings>;
  paperRef: RefObject<HTMLDivElement | null>;
  onFootnoteDelete?: (id: string) => void;
  pages: number;
}) {
  const footnoteMeasure = useRef<HTMLDivElement>(null);
  const [editingNote, setEditingNote] = useState<string | null>(null);
  const deleteEmptyNote = (id: string) => {
    if (!editor || inlineCitations?.[id]) return;
    const markers: { pos: number; size: number }[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (markers.length) return false;
      if (node.type.name !== "footnoteReference") return undefined;
      if (String(node.attrs.id) !== id) return undefined;
      markers.push({ pos, size: node.nodeSize });
      return false;
    });
    const [marker] = markers;
    if (!marker) return;
    setEditingNote(null);
    onFootnoteDelete?.(id);
    editor
      .chain()
      .command(({ tr }) => { closeHistory(tr); return true; }) // never one step with the letters just typed
      .focus()
      .deleteRange({ from: marker.pos, to: marker.pos + marker.size })
      .setTextSelection(marker.pos)
      .run();
  };
  const referencedIds: string[] = [];
  editor?.state.doc.descendants((node) => {
    const id =
      node.type.name === "footnoteReference" ? String(node.attrs.id) : "";
    if (id && !inlineCitations?.[id] && !referencedIds.includes(id)) referencedIds.push(id);
  });
  const referencedKey = referencedIds.join("\n");
  const notes = referencedIds.flatMap((id) => {
    const note = footnotes?.find((item) => item.id === id);
    return note ? [note] : [];
  });
  // Rows show the same numbers as the markers: section-local when numbering restarts per section.
  const numberedNotes = restartPerSection
    ? notes.map((note) => ({ ...note, number: referencedIds.indexOf(note.id) + 1 }))
    : notes;
  const notesKey = JSON.stringify(notes);
  const { plan: footnotePlan, overlong: hasOverlongFootnote } =
    useFootnoteLayout({
      editor,
      layout,
      geometry,
      documentSettings,
      placement: documentSettings?.notes ?? "foot",
      editingNote,
      notesKey,
      paperRef,
      measureRef: footnoteMeasure,
    });
  // Endnotes (RP-19) can need a sheet past the last text page.
  const endNotes = documentSettings?.notes === "end" ? footnotePlan?.end : undefined;
  const sheets = endNotes
    ? Math.max(
        pages,
        endNotes.page + 1,
        Math.floor((endNotes.top + endNotes.height - 1) / (geometry.height + geometry.gap)) + 1,
      )
    : pages;
  const knownNotes = useRef<Set<string> | null>(null);
  const pendingNotes = useRef<string[]>([]);
  useEffect(() => {
    knownNotes.current = null;
    pendingNotes.current = [];
    return () => knownNotes.current?.forEach((id) => notesSeen.add(id));
  }, [itemId]);
  useEffect(() => {
    // Without an editor the notes are not known yet: none of them may pass for new when it arrives (a kept body).
    if (!editor) return;
    const ids = new Set(referencedIds);
    const known = knownNotes.current;
    if (known) {
      for (const id of ids) {
        if (!known.has(id) && !notesSeen.has(id) && !pendingNotes.current.includes(id))
          pendingNotes.current.push(id);
      }
    }
    knownNotes.current = new Set([...(known ?? []), ...ids]); // a note that an undo brings back is not new
    pendingNotes.current = pendingNotes.current.filter((id) => {
      if (!ids.has(id)) return false;
      const note = notes.find((item) => item.id === id);
      // A note that cites a source already has its text: opening the empty field would hide the citation.
      return !note || (note.text === "" && !note.sourced);
    });
    const ready = pendingNotes.current.find((id) =>
      notes.some((item) => item.id === id),
    );
    if (!ready) return;
    pendingNotes.current = pendingNotes.current.filter((id) => id !== ready);
    setEditingNote(ready);
  }, [editor, referencedKey, notesKey]);
  useEffect(() => {
    if (editingNote && !notes.some((item) => item.id === editingNote))
      setEditingNote(null);
  }, [editingNote, notesKey]);
  return {
    notes,
    numberedNotes,
    footnotePlan,
    hasOverlongFootnote,
    endNotes,
    sheets,
    editingNote,
    setEditingNote,
    deleteEmptyNote,
    footnoteMeasure,
  };
}
