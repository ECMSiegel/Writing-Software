import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { authors } from "./names";
import { reportNumberOf } from "./fields";
import { endPeriod, link, shortTitle } from "./text";
const reportCitation = (s: Source, mode: CitationMode, locator: string): CitationPart[] | null => {
  const bib = mode === "bibliography";
  const title = s.title.trim();
  // The plain year wins; publishedDate supplies the year only when it is empty.
  const year = s.year?.trim() || /^\d{4}/.exec(s.publishedDate?.trim() ?? "")?.[0] || "";
  if (!title || !/^\d{4}$/.test(year)) return null;
  const name = authors(s, bib, mode === "short", "author", bib);
  if (!name) return null;
  if (mode === "short") {
    const short = shortTitle(s).trim() || title;
    return [
      { text: `${name}, ` },
      { text: short, italic: true },
      { text: `${locator ? `, ${locator}` : ""}.` },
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
      { text: `.${number ? ` Report no. ${number}.` : ""} ${pubYear}.${web ? ` ${endPeriod(web)}` : ""}` },
    ];
  return [
    { text: `${name}, ` },
    { text: title, italic: true },
    { text: `${number ? `, Report no. ${number}` : ""} (${pubYear})${locator ? `, ${locator}` : ""}${web ? `, ${web}` : ""}.` },
  ];
};
export const reportKind: KindModule = { build: reportCitation };
