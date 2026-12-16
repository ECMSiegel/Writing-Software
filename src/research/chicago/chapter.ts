import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { authors, joinNames, namesForRole } from "./names";
import { endPeriod, link, quotedChapterTitle, shortTitle } from "./text";
// Edition rule (CH-4 writes the same rule for books): digits give "2nd ed."; text ending in ed. or edition stays; other text gets " ed.".
const editionText = (value: string | undefined) => {
  const v = value?.trim();
  if (!v) return "";
  if (/^\d+$/.test(v)) {
    const n = Number(v), last = n % 100;
    const suffix = last >= 11 && last <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
    return `${n}${suffix} ed.`;
  }
  return /(ed\.|edition)$/i.test(v) ? v : `${v} ed.`;
};
const chapterCitationParts = (
  s: Source,
  mode: CitationMode,
  locator: string,
): CitationPart[] | null => {
  const editors = namesForRole(s, "editor");
  const translators = namesForRole(s, "translator");
  const container = s.container?.trim();
  const publisher = s.publisher?.trim();
  // The plain year wins; publishedDate supplies the year only when it is empty.
  const year = s.year?.trim() || /^\d{4}/.exec(s.publishedDate?.trim() ?? "")?.[0] || "";
  const author = authors(s, mode === "bibliography", mode === "short", "author", mode === "bibliography");
  if (!author || !container || !year) return null;
  const edition = editionText(s.edition);
  const pubYear = [publisher, year].filter(Boolean).join(", ");
  const web = link(s);
  const title = mode === "short" ? shortTitle(s).trim() || s.title : s.title;
  const people = [
    editors.length ? `edited by ${joinNames(editors)}` : "",
    translators.length ? `translated by ${joinNames(translators)}` : "",
  ].filter(Boolean).join(" and ");
  if (mode === "short") {
    return [
      { text: `${author}, ` },
      { text: quotedChapterTitle(title, locator ? "," : ".") },
      ...(locator ? [{ text: ` ${locator}.` }] : []),
    ];
  }
  if (mode === "bibliography") {
    return [
      { text: `${endPeriod(author)} ` },
      { text: quotedChapterTitle(title, ".") },
      { text: " In " },
      { text: container, italic: true },
      { text: `${edition ? `, ${edition}` : ""}${people ? `, ${people}` : ""}. ${pubYear}.${web ? ` ${web}.` : ""}` },
    ];
  }
  return [
    { text: `${author}, ` },
    { text: quotedChapterTitle(title, ",") },
    { text: " in " },
    { text: container, italic: true },
    {
      text: `${edition ? `, ${edition}` : ""}${editors.length ? `, ed. ${joinNames(editors)}` : ""}${translators.length ? `, trans. ${joinNames(translators)}` : ""} (${pubYear})${locator ? `, ${locator}` : ""}${web ? `, ${web}` : ""}.`,
    },
  ];
};
export const chapterKind: KindModule = { build: chapterCitationParts };
