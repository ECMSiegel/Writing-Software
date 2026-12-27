import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { authors } from "./names";
import { reportNumberOf } from "./fields";
import { endPeriod, link, shortTitle, stopAfter, YEARS, yearOf } from "./text";
const reportCitation = (s: Source, mode: CitationMode, locator: string): CitationPart[] | null => {
  const bib = mode === "bibliography";
  const title = s.title.trim();
  const year = yearOf(s);
  if (!title || !YEARS.test(year)) return null;
  const name = authors(s, bib, mode === "short", "author", bib);
  if (!name) return null;
  if (mode === "short") {
    const short = shortTitle(s).trim() || title;
    return [
      { text: `${name}, ` },
      { text: short, italic: true },
      { text: `${locator ? `, ${locator}.` : stopAfter(short)}` },
    ];
  }
  const number = reportNumberOf(s);
  const publisher = s.publisher?.trim() || s.institution?.trim() || "";
  const pubYear = [publisher, year].filter(Boolean).join(", ");
  const web = link(s);
  if (bib)
    return [
      { text: `${endPeriod(name)} ` },
      { text: title, italic: true },
      { text: `${stopAfter(title)}${number ? ` Report no. ${number}.` : ""} ${pubYear}.${web ? ` ${endPeriod(web)}` : ""}` },
    ];
  return [
    { text: `${name}, ` },
    { text: title, italic: true },
    { text: `${number ? `, Report no. ${number}` : ""} (${pubYear})${locator ? `, ${locator}` : ""}${web ? `, ${web}` : ""}.` },
  ];
};
export const reportKind: KindModule = { build: reportCitation };
