// The one place that asks "which citation style is this project in?". Today every project is Chicago;
// cards AP-1 to AP-7 add the APA answers. Callers ask here instead of reaching into the Chicago builders.
import type { Footnote, ResearchData, ResolvedNoteForm } from "./types";
import { footnoteParts, type CitationPart } from "./citations";
import { bibliographyItems, type BibliographyItem } from "./bibliography";
import { orderReferences } from "./apa/references";
import type { Project } from "../model";
import type { DocumentSettings } from "./types";
import type { ApaFormatted } from "./apa/types";

export type CitationStyleId = "chicago" | "apa";

/** The project's citation style; a project that never chose one is Chicago. */
export function citationStyleOf(data?: { citationStyle?: string }): CitationStyleId {
  return data?.citationStyle === "apa" ? "apa" : "chicago";
}

/** How a mark in the text reads: a numbered note (Chicago) or an inline author-date citation (APA). */
export function markKind(note: Footnote | undefined, data?: ResearchData): "note" | "inline" {
  if (citationStyleOf(data) !== "apa") return "note";
  return note?.sourceId && !note.text.trim() ? "inline" : "note";
}

/** The heading of the list of sources. */
export function listTitle(data?: ResearchData): string {
  return citationStyleOf(data) === "apa" ? "References" : "Bibliography";
}

const PENDING: CitationPart[] = [{ text: "(…)" }];

/** The text of one note: Chicago's note form, or under APA the writer's text with the parenthetical after it. */
export function noteParts(
  note: Footnote,
  data: ResearchData,
  form?: ResolvedNoteForm,
  locator?: string,
  apa?: ApaFormatted,
): CitationPart[] {
  if (citationStyleOf(data) !== "apa") return footnoteParts(note, data, form, locator);
  const cite = note.sourceId ? (apa ? apa.inNote[note.id] ?? apa.inText[note.id] ?? [] : PENDING) : [];
  const text = note.text.trim() ? [{ text: note.text + (cite.length ? " " : "") }] : [];
  return [...text, ...cite];
}

/** The in-text citation a mark draws under APA: undefined when the engine has no entry for it, "(…)" before the first result. */
export function inlineParts(id: string, apa?: ApaFormatted): CitationPart[] | undefined {
  return apa ? apa.inText[id] : PENDING;
}

/** The entries of the list of sources: the Chicago bibliography, or the APA References. */
export function referenceItems(
  project: Pick<Project, "order" | "entries" | "research">,
  settings?: Pick<DocumentSettings, "bibliographyOrder" | "bibliographyScope">,
  apa?: ApaFormatted,
): BibliographyItem[] {
  if (citationStyleOf(project.research) !== "apa") return bibliographyItems(project, settings);
  return orderReferences(project, settings, apa);
}
