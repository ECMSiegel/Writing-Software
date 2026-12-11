import { needsManualNote } from "./citations";
import { sectionReferences } from "./noteForms";
import { citationStyleOf } from "./citationStyle";
import { genreOf, isUnpublished, mediumOf } from "./chicago/fields";
import { namesForRole } from "./chicago/names";
import { parseDate } from "./chicago/text";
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
 * Required fields are each kind's own gate (the same fields its Chicago builder
 * needs). Who the work is by (author, editor, or none) is not judged: an
 * anonymous work is fine when its note is complete.
 */
const missingRequiredField = (source: Source) => {
  // Both notes typed by hand: nothing is left for the export to build.
  if (source.manualFull?.trim() && source.manualShort?.trim()) return false;
  if (!source.title.trim()) return true;
  const has = (value: string | undefined) => !!value?.trim();
  // A year, a publication date or (for a talk or conference) an event date counts as dated.
  const dated = has(source.year) || has(source.publishedDate) || has(source.eventDate);
  switch (source.kind) {
    case "book":
      return !dated;
    case "journal":
      return !dated || !has(source.journal);
    case "website":
      return !(dated || has(source.accessed)) || !has(source.url);
    case "chapter":
      return !has(source.container) || !dated;
    case "thesis":
      return !has(source.institution) || !dated || !genreOf(source);
    case "report":
      return !dated;
    case "conference":
      return !(has(source.event) || has(source.container)) || !dated;
    case "newspaper":
      return !has(source.container) || !parseDate(source.publishedDate);
    case "interview":
      return isUnpublished(source)
        ? !parseDate(source.publishedDate)
        : !has(source.container) || !parseDate(source.publishedDate) || !namesForRole(source, "interviewer").length;
    case "media":
      return mediumOf(source).toLowerCase() === "podcast" && !namesForRole(source, "host").length;
    default:
      return false;
  }
};

/**
 * APA rule list: APA prints "n.d." for a missing date and its engine builds
 * every kind from what is there, so the only gap is a source with neither a
 * named author nor a title (nothing to start the reference with).
 */
const apaMissingRequiredField = (source: Source) => {
  if (source.manualFull?.trim() && source.manualShort?.trim()) return false;
  const named = source.authors.some((name) => name.trim()) ||
    !!source.creators?.some((c) => c.role === "author" && (c.family?.trim() || c.given?.trim() || c.literal?.trim()));
  return !named && !source.title.trim();
};

const requiresLocator = (source: Source) =>
  ["book", "chapter", "journal", "thesis", "report", "conference"].includes(source.kind);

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
  const apa = citationStyleOf(research) === "apa";
  // Chicago: each kind's own gate. APA: the separate rule list above.
  const incomplete = (source: Source, locator?: string) =>
    apa
      ? apaMissingRequiredField(source)
      : needsManualNote(source, "full", locator) ||
        needsManualNote(source, "short", locator) ||
        missingRequiredField(source);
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

      // APA: a footnote record has no link to the quote it came from, so a missing
      // page is never flagged (AP-16 default; recorded as a limit).
      if (!apa && requiresLocator(source) && !note.locator?.trim()) {
        issueList.push({
          kind: "missing-page",
          sourceId: source.id,
          ...location,
          text: missingPageText(source),
        });
      }

      if (
        !incompleteSources.has(source.id) &&
        incomplete(source, note.locator)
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
      incomplete(source)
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
