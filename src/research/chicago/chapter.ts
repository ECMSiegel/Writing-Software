import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { authors, joinNames, namesForRole } from "./names";
import { quotedChapterTitle, shortTitle } from "./text";
const chapterCitationParts = (
  s: Source,
  mode: CitationMode,
  locator: string,
): CitationPart[] | null => {
  const editors = namesForRole(s, "editor");
  const container = s.container?.trim();
  const publisher = s.publisher?.trim();
  const year = s.year?.trim();
  const author = authors(s, mode === "bibliography", mode === "short", "author", mode === "bibliography");
  // This automatic formatter intentionally covers the reviewed, print edited-book example only.
  if (!author || !editors.length || !container || !publisher || !year || s.doi || s.url || s.edition?.trim()) return null;
  const title = mode === "short" ? shortTitle(s).trim() || s.title : s.title;
  if (mode === "short") {
    return [
      { text: `${author}, ` },
      { text: quotedChapterTitle(title, locator ? "," : ".") },
      ...(locator ? [{ text: ` ${locator}.` }] : []),
    ];
  }
  if (mode === "bibliography") {
    return [
      { text: `${author}. ` },
      { text: quotedChapterTitle(title, ".") },
      { text: " In " },
      { text: container, italic: true },
      { text: `, edited by ${joinNames(editors)}. ${publisher}, ${year}.` },
    ];
  }
  return [
    { text: `${author}, ` },
    { text: quotedChapterTitle(title, ",") },
    { text: " in " },
    { text: container, italic: true },
    { text: `, ed. ${joinNames(editors)} (${publisher}, ${year})${locator ? `, ${locator}` : ""}.` },
  ];
};
export const chapterKind: KindModule = { build: chapterCitationParts };
