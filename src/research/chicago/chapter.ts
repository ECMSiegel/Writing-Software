import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { authors, joinNames, namesForRole } from "./names";
import { endPeriod, link, quote, shortTitle, stopAfter, yearOf } from "./text";
import { editionText } from "./book";
const chapterCitationParts = (
  s: Source,
  mode: CitationMode,
  locator: string,
): CitationPart[] | null => {
  const editors = namesForRole(s, "editor");
  const translators = namesForRole(s, "translator");
  const container = s.container?.trim();
  const publisher = s.publisher?.trim();
  const year = yearOf(s);
  const author = authors(s, mode === "bibliography", mode === "short", "author", mode === "bibliography");
  if (!author || !container || !year) return null;
  const edition = s.edition?.trim() ? editionText(s.edition) : "";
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
      { text: quote(title, locator ? "," : ".") },
      ...(locator ? [{ text: ` ${locator}.` }] : []),
    ];
  }
  if (mode === "bibliography") {
    const about = `${edition ? `, ${edition}` : ""}${people ? `, ${people}` : ""}`;
    return [
      { text: `${endPeriod(author)} ` },
      { text: quote(title, ".") },
      { text: " In " },
      { text: container, italic: true },
      { text: `${about ? endPeriod(about) : stopAfter(container)} ${endPeriod(pubYear)}${web ? ` ${web}.` : ""}` },
    ];
  }
  return [
    { text: `${author}, ` },
    { text: quote(title, ",") },
    { text: " in " },
    { text: container, italic: true },
    {
      text: `${edition ? `, ${edition}` : ""}${editors.length ? `, ed. ${joinNames(editors)}` : ""}${translators.length ? `, trans. ${joinNames(translators)}` : ""} (${pubYear})${locator ? `, ${locator}` : ""}${web ? `, ${web}` : ""}.`,
    },
  ];
};
export const chapterKind: KindModule = { build: chapterCitationParts };
