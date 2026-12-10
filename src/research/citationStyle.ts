// The one place that asks "which citation style is this project in?". Today every project is Chicago;
// cards AP-1 to AP-7 add the APA answers. Callers ask here instead of reaching into the Chicago builders.
import type { Footnote, ResearchData, ResolvedNoteForm } from "./types";
import { footnoteParts, type CitationPart } from "./citations";

export type CitationStyleId = "chicago" | "apa";

/**
 * The project's citation style; a project that never chose one is Chicago.
 * `| ResearchData` because that type has no `citationStyle` until card AP-1 (TypeScript refuses a type with no field in common).
 */
export function citationStyleOf(data?: { citationStyle?: string } | ResearchData): CitationStyleId {
  void data;
  return "chicago";
}

/** How a mark in the text reads: a numbered note (Chicago) or an inline author-date citation (APA). */
export function markKind(note: Footnote | undefined, data?: ResearchData): "note" | "inline" {
  void note;
  void data;
  return "note";
}

/** The heading of the list of sources. */
export function listTitle(data?: ResearchData): string {
  void data;
  return "Bibliography";
}

/** The text of one note: Chicago's note form. */
export function noteParts(
  note: Footnote,
  data: ResearchData,
  form?: ResolvedNoteForm,
  locator?: string,
): CitationPart[] {
  return footnoteParts(note, data, form, locator);
}
