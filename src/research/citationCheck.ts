import { needsManualNote } from "./citations";
import { sectionReferences } from "./noteForms";
import type { Project } from "../model";
import type { Source } from "./types";

export type CitationCheckIssue = {
  kind:
    | "missing-page"
    | "incomplete-source"
    | "uncited-source"
    | "note-without-source";
  sourceId?: string;
  footnoteId?: string;
  entryId?: string;
  text: string;
};

/**
 * Required fields mirror the source form's shared review checklist. Who the
 * work is by (author, editor, or none) is not judged: an anonymous work is
 * fine when its note is complete.
 */
const missingRequiredField = (source: Source) => {
  // Both notes typed by hand: nothing is left for the export to build.
  if (source.manualFull?.trim() && source.manualShort?.trim()) return false;
  return (
    !source.title.trim() ||
    !(
      source.year?.trim() ||
      source.publishedDate?.trim() ||
      (source.kind === "website" && source.accessed?.trim())
    ) ||
    (source.kind === "journal" && !source.journal?.trim()) ||
    (source.kind === "website" && !source.url?.trim())
  );
};

const requiresLocator = (source: Source) =>
  source.kind === "book" ||
  source.kind === "chapter" ||
  source.kind === "journal";

const missingPageText = (source: Source) =>
  `Add a page or section number for “${source.title.trim() || "Untitled source"}”.`;

const incompleteText = (source: Source) =>
  `Review the citation details for “${source.title.trim() || "Untitled source"}”.`;

/** Finds citation issues without changing the project or its research records. */
export function citationCheck(project: Project): CitationCheckIssue[] {
  const research = project.research ?? {
    sources: [],
    notes: [],
    footnotes: [],
  };
  const sources = new Map(
    research.sources.map((source) => [source.id, source]),
  );
  const footnotes = new Map(research.footnotes.map((note) => [note.id, note]));
  const locations = new Map<string, { entryId: string }>();
  const issueList: CitationCheckIssue[] = [];
  const citedSources = new Set<string>();
  const incompleteSources = new Set<string>();

  for (const { sectionId, ids } of sectionReferences(project)) {
    for (const footnoteId of ids) {
      if (locations.has(footnoteId)) continue;
      locations.set(footnoteId, { entryId: sectionId });
      const note = footnotes.get(footnoteId);
      if (!note) {
        issueList.push({
          kind: "note-without-source",
          footnoteId,
          entryId: sectionId,
          text: "This footnote marker has no footnote record.",
        });
        continue;
      }
      if (!note.sourceId) continue;

      const source = sources.get(note.sourceId);
      if (!source) {
        issueList.push({
          kind: "note-without-source",
          footnoteId,
          entryId: sectionId,
          text: "This footnote's source was deleted.",
        });
        continue;
      }
      citedSources.add(source.id);
      const location = { footnoteId, entryId: sectionId };

      if (requiresLocator(source) && !note.locator?.trim()) {
        issueList.push({
          kind: "missing-page",
          sourceId: source.id,
          ...location,
          text: missingPageText(source),
        });
      }

      if (
        !incompleteSources.has(source.id) &&
        (needsManualNote(source, "full", note.locator) ||
          needsManualNote(source, "short", note.locator) ||
          missingRequiredField(source))
      ) {
        incompleteSources.add(source.id);
        issueList.push({
          kind: "incomplete-source",
          sourceId: source.id,
          ...location,
          text: incompleteText(source),
        });
      }
    }
  }

  for (const source of research.sources) {
    if (
      !incompleteSources.has(source.id) &&
      (needsManualNote(source, "full") ||
        needsManualNote(source, "short") ||
        missingRequiredField(source))
    ) {
      incompleteSources.add(source.id);
      issueList.push({
        kind: "incomplete-source",
        sourceId: source.id,
        text: incompleteText(source),
      });
    }
    if (!citedSources.has(source.id)) {
      issueList.push({
        kind: "uncited-source",
        sourceId: source.id,
        text: `“${source.title.trim() || "Untitled source"}” is not cited in the manuscript.`,
      });
    }
  }

  // Only records the manuscript references are exported, so only those are reported.
  for (const note of research.footnotes) {
    const location = locations.get(note.id);
    if (location && !note.sourceId && !note.text.trim()) {
      issueList.push({
        kind: "note-without-source",
        footnoteId: note.id,
        entryId: location.entryId,
        text: "This empty footnote has no source or note text.",
      });
    }
  }

  return issueList;
}
