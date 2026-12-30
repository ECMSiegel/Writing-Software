import type { Footnote, ResearchData, ResolvedNoteForm, Source } from "./types";
import type { CitationPart } from "./chicago/types";
import { kinds } from "./chicago";
import { leadingName } from "./chicago/names";
import { end } from "./chicago/text";
import { manualPlaceholders, manualRequired } from "./chicago/manual";
export type { CitationPart };
/** True when the source's note form is still the manual-required placeholder. */
export const needsManualNote = (s: Source, mode: "full" | "short", locator = "") =>
  manualPlaceholders.has(citationParts(s, mode, locator));
export function citationParts(
  s: Source,
  mode: "full" | "short" | "bibliography" = "full",
  locator = "",
): CitationPart[] {
  const manual = mode === "bibliography" ? s.manualBibliography : mode === "short" ? s.manualShort : s.manualFull;
  if (manual?.trim()) return [{ text: manual }];
  return kinds[s.kind].build(s, mode, locator.trim()) ?? manualRequired(s, mode);
}
export const formatCitation = (
  s: Source,
  mode: "full" | "short" | "bibliography" = "full",
  locator = "",
) =>
  citationParts(s, mode, locator)
    .map((p) => p.text)
    .join("");
export function footnoteParts(
  note: Footnote,
  data: ResearchData,
  form?: ResolvedNoteForm,
  /** The resolved context's locator; for Ibid. it is blank when the place repeats. */
  locator = note.locator ?? "",
): CitationPart[] {
  const source = data.sources.find((s) => s.id === note.sourceId);
  return [
    ...(note.text ? [{ text: note.text + (source ? " " : "") }] : []),
    ...(source
      ? form === "ibid"
        ? [{ text: locator.trim() ? `Ibid., ${locator.trim()}.` : "Ibid." }]
        : citationParts(source, form ?? (note.shortened ? "short" : "full"), locator)
      : []),
  ];
}
export function footnoteText(note: Footnote, data: ResearchData, form?: ResolvedNoteForm, locator?: string) {
  return footnoteParts(note, data, form, locator)
    .map((p) => p.text)
    .join("");
}
const dropArticle = (text: string): string =>
  text.replace(/^(?:a|an|the)\s+/i, "") || text;

export function bibliography(data: ResearchData) {
  return [...data.sources]
    .map((s) => ({
      s,
      key: dropArticle(kinds[s.kind].sortKey?.(s) ?? (leadingName(s, true) || s.title.trimStart())),
    }))
    .sort((a, b) => a.key.localeCompare(b.key))
    .map(({ s }) => {
      const parts = citationParts(s, "bibliography");
      const printed = parts.map((p) => p.text).join("");
      return {
        id: s.id,
        parts,
        // A manual-required placeholder is exported exactly as the Bibliography page shows it (no added full stop).
        text: s.manualBibliography?.trim() ? s.manualBibliography : manualPlaceholders.has(parts) ? printed : end(printed),
      };
    });
}
/** Each style's own guides, by its publisher. */
export const citationGuidance = {
  chicago: {
    name: "Chicago 18",
    citation: "https://www.chicagomanualofstyle.org/tools_citationguide/citation-guide-1.html",
    layout: "https://www.chicagomanualofstyle.org/turabian/Student-Tip-Sheets.html",
  },
  apa: {
    name: "APA 7",
    citation: "https://apastyle.apa.org/style-grammar-guidelines/references/examples",
    layout: "https://apastyle.apa.org/style-grammar-guidelines/paper-format",
  },
};

