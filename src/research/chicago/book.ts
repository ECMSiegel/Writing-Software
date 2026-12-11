import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { authors, joinNames, namesForRole } from "./names";
import { closeNote } from "./finish";
import { leadParts } from "./lead";
/** "2" -> "2nd ed."; text already ending in "ed." or "edition" as typed; other text gets " ed." added. */
export const editionText = (edition: string): string => {
  const value = edition.trim();
  if (/^\d+$/.test(value)) {
    const n = Number(value),
      tens = n % 100,
      suffix = tens >= 11 && tens <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
    return `${n}${suffix} ed.`;
  }
  return /(ed\.|edition)$/i.test(value) ? value : `${value} ed.`;
};
const bookCitation = (s: Source, mode: CitationMode, locator: string): CitationPart[] | null => {
  const bib = mode === "bibliography",
    short = mode === "short";
  const parts = leadParts(s, mode, locator);
  if (short) return parts;
  // The plain year wins; publishedDate supplies the year only when it is empty.
  const year = s.year || /^\d{4}/.exec(s.publishedDate?.trim() ?? "")?.[0] || "";
  const title = s.title || "[Untitled source]";
  // A book with an author and an editor prints the editor: "ed. John Editor" in notes, "Edited by" in bibliography.
  const editors = namesForRole(s, "editor");
  const withEditor = editors.length > 0 && !!authors(s, bib, short);
  const translators = namesForRole(s, "translator");
  const edition = s.edition?.trim() ? editionText(s.edition) : "";
  // No year with a publisher prints "n.d."; with neither there are no parentheses and no stray full stop.
  const pubYear = [s.publisher, year || (s.publisher ? "n.d." : "")].filter(Boolean).join(", ");
  // A title ending in ? or ! takes no full stop before what follows.
  const sep = /[?!]$/.test(title) ? " " : ". ";
  if (bib) {
    const items = [
      edition,
      withEditor ? `Edited by ${joinNames(editors)}.` : "",
      translators.length ? `Translated by ${joinNames(translators)}.` : "",
    ].filter(Boolean);
    const text = items.join(" ");
    parts.push({ text: pubYear ? `${sep}${text ? text + " " : ""}${pubYear}` : text ? `${sep}${text.replace(/\.$/, "")}` : "" });
  } else
    parts.push({
      text: `${edition ? ", " + edition : ""}${withEditor ? `, ed. ${joinNames(editors)}` : ""}${translators.length ? `, trans. ${joinNames(translators)}` : ""}${pubYear ? ` (${pubYear})` : ""}`,
    });
  if (!bib && locator)
    parts.push({ text: ", " + locator });
  return closeNote(parts, s, bib);
};
export const bookKind: KindModule = { build: bookCitation };
