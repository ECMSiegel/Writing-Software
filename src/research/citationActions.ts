import type { ProjectRider } from "../editor/projectRider";
import { emptyResearch, type Footnote, type ResearchData, type ResearchNote, type Source, type SourceCreator } from "./types";

export type NewId = () => string;
const id = () => crypto.randomUUID();

export const kindLabels: Record<Source["kind"], string> = {
  book: "Book", journal: "Journal article", website: "Website", chapter: "Book chapter",
  thesis: "Thesis or dissertation", report: "Report", conference: "Conference work",
  newspaper: "Newspaper article", interview: "Interview", media: "Media", other: "Other",
};
export const firstWords = (text: string) => {
  const words = text.trim().split(/\s+/);
  return words.slice(0, 6).join(" ") + (words.length > 6 ? "…" : "");
};
const leadName = (source: Source) => {
  const first = source.authors.find((name) => name.trim())?.trim();
  if (!first) return "";
  return first.includes(",") ? first.split(",")[0].trim() : (first.split(/\s+/).at(-1) ?? "");
};
export const sourceSummary = (source: Source) =>
  [leadName(source), source.title.trim() || "Untitled source"].filter(Boolean).join(" -- ") +
  (source.year ? ` (${source.year})` : "");

export function addLookedUpSource(data: ResearchData, source: Omit<Source, "id">, newId: NewId = id) {
  const sourceId = newId();
  return { data: { ...data, sources: [...data.sources, { id: sourceId, ...source }] }, id: sourceId };
}
export function blankSource(newId: NewId = id): Source {
  return { id: newId(), kind: "book", title: "", authors: [] };
}
export function addManualSource(data: ResearchData, newId: NewId = id) {
  const source = blankSource(newId);
  return { data: { ...data, sources: [...data.sources, source] }, id: source.id };
}

// A choice from a list is not typing: the source type and its kin, and the ready-made types of work of a thesis.
const pickedKeys = ["kind", "medium", "periodicalKind"];
const thesisWorkTypes = ["PhD diss.", "master's thesis", "unpublished manuscript"];

/** Whether a change to a blank draft carries typed text (a space counts), so the draft is now a source. */
export function draftHasText(draft: Source, patch: Partial<Source>): boolean {
  return Object.entries(patch).some(([key, value]) => {
    if (pickedKeys.includes(key)) return false;
    if (key === "genre" && draft.kind === "thesis" && thesisWorkTypes.includes(String(value))) return false;
    if (key === "authors") return (value as string[]).some((name) => name !== "");
    if (key === "creators") return (value as SourceCreator[]).some((c) => !!(c.literal || c.given || c.family || c.suffix || c.abbreviation));
    return typeof value === "string" && value !== "";
  });
}
export function addCitation(data: ResearchData, sourceId: string | undefined, newId: NewId = id) {
  const footnoteId = newId();
  return { data: { ...data, footnotes: [...data.footnotes, { id: footnoteId, text: "", ...(sourceId ? { sourceId } : {}) }] }, footnoteId };
}
/** Cite here: the citation's record, and a blank draft with it, ride on the mark: one step, and nothing when it is refused. */
export const citeRider = (id: string, source: Source, blank: boolean): ProjectRider => ({
  label: "Cite here",
  amend: (p) => {
    const research = p.research ?? emptyResearch();
    return { ...p, research: addCitation(blank ? { ...research, sources: [...research.sources, source] } : research, source.id, () => id).data };
  },
});
export function patchSource(data: ResearchData, id: string, patch: Partial<Source>): ResearchData {
  return { ...data, sources: data.sources.map((s) => s.id === id ? { ...s, ...patch } : s) };
}
export function patchFootnote(data: ResearchData, id: string, patch: Partial<Footnote>): ResearchData {
  return { ...data, footnotes: data.footnotes.map((f) => f.id === id ? { ...f, ...patch } : f) };
}
export function removeSource(data: ResearchData, id: string): { data: ResearchData } | { error: string } {
  if (data.footnotes.some((f) => f.sourceId === id) || data.notes.some((n) => n.sourceId === id))
    return { error: "Remove the quotes and footnotes linked to this source before deleting it. Footnotes can be unlinked." };
  return { data: { ...data, sources: data.sources.filter((s) => s.id !== id) } };
}
export function patchResearchNote(data: ResearchData, id: string, patch: Partial<ResearchNote>): ResearchData {
  return { ...data, notes: data.notes.map((n) => n.id === id ? { ...n, ...patch } : n) };
}
