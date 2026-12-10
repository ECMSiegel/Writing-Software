import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { authors, joinNames, namesForRole } from "./names";
import { closeNote } from "./finish";
import { leadParts } from "./lead";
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
  // With neither publisher nor year there are no parentheses and no stray full stop.
  const pubYear = [s.publisher, year].filter(Boolean).join(", ");
  const edited = withEditor ? `Edited by ${joinNames(editors)}` : "";
  // A title ending in ? or ! takes no full stop before what follows.
  const sep = /[?!]$/.test(title) ? " " : ". ";
  parts.push({
    text: bib
      ? pubYear ? `${sep}${edited ? edited + ". " : ""}${pubYear}` : edited ? `${sep}${edited}` : ""
      : `${withEditor ? `, ed. ${joinNames(editors)}` : ""}${pubYear ? ` (${pubYear})` : ""}`,
  });
  if (!bib && locator)
    parts.push({ text: ", " + locator });
  return closeNote(parts, s, bib);
};
export const bookKind: KindModule = { build: bookCitation };
