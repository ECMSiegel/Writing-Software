// The records of footnotes that came with a paste. Their markers are in the pasted text; the records are added in the
// same change as the text, and only for markers that are in the section afterwards (CONTRACTS K9.2).
import type { JSONContent } from "@tiptap/react";
import { footnoteNumbersForSection } from "../editor/footnoteLayout";
import type { ProjectRider } from "../editor/projectRider";
import { emptyResearch, type ResearchData } from "./types";

export type PastedNote = { id: string; text: string };

export const markerIdsIn = (content: JSONContent): Set<string> => new Set(Object.keys(footnoteNumbersForSection(content)));

export function addPastedNotes(data: ResearchData | undefined, notes: PastedNote[]): ResearchData {
  const research = data ?? emptyResearch();
  const had = new Set(research.footnotes.map((note) => note.id));
  return { ...research, footnotes: [...research.footnotes, ...notes.filter((note) => !had.has(note.id))] };
}

export const notesRider = (entryId: string, notes: PastedNote[]): ProjectRider => ({
  label: "Paste",
  amend(p) {
    const here = markerIdsIn(p.entries.find((entry) => entry.id === entryId)?.content ?? {});
    const landed = notes.filter((note) => here.has(note.id));
    return landed.length ? { ...p, research: addPastedNotes(p.research, landed) } : p;
  },
});
