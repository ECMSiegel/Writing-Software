import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { authors } from "./names";
import { archiveLocationOf, archiveOf, genreOf, isUnpublished } from "./fields";
import { endPeriod, formatDate, link, quote, shortTitle } from "./text";
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
// Any other kind of source: only a title is needed. Three shapes -- in a container, a described unpublished work, or book-like.
const otherCitation = (s: Source, mode: CitationMode, locator: string): CitationPart[] | null => {
  const bib = mode === "bibliography";
  const title = s.title.trim();
  if (!title) return null;
  const container = s.container?.trim() ?? "";
  const publisher = s.publisher?.trim() ?? "";
  const genre = genreOf(s).trim();
  const year = s.year?.trim() || /^\d{4}/.exec(s.publishedDate?.trim() ?? "")?.[0] || "";
  const name = authors(s, bib, mode === "short", "author", bib);
  const described = !container && !publisher && (genre !== "" || isUnpublished(s));
  const bookLike = !container && !described;
  if (mode === "short") {
    const short = shortTitle(s).trim() || title;
    const lead = name ? `${name}, ` : "";
    if (bookLike) return [{ text: lead }, { text: short, italic: true }, { text: `${locator ? `, ${locator}` : ""}.` }];
    return [{ text: `${lead}${quote(short, locator ? "," : ".")}${locator ? ` ${locator}.` : ""}` }];
  }
  const web = link(s);
  const lead = name ? (bib ? `${endPeriod(name)} ` : `${name}, `) : "";
  if (container) {
    const date = s.publishedDate?.trim() ? formatDate(s.publishedDate.trim()) : year;
    if (bib)
      return [{ text: `${lead}${quote(title, ".")} ` }, { text: container, italic: true }, { text: `${date ? `, ${date}` : ""}.${web ? ` ${endPeriod(web)}` : ""}` }];
    return [
      { text: `${lead}${quote(title, ",")} ` },
      { text: container, italic: true },
      { text: `${date ? `, ${date}` : ""}${locator ? `, ${locator}` : ""}${web ? `, ${web}` : ""}.` },
    ];
  }
  if (described) {
    const archive = archiveOf(s), id = archiveLocationOf(s);
    const place = archive ? (id ? `${archive} (${id})` : archive) : "";
    if (bib) {
      const first = [genre ? upperFirst(genre) : "", year].filter(Boolean).join(", ");
      return [{ text: `${lead}${quote(title, ".")}${first ? ` ${first}.` : ""}${place ? ` ${endPeriod(place)}` : ""}` }];
    }
    const tail = [genre ? lowerFirst(genre) : "", year, locator, place, web].filter(Boolean).join(", ");
    return [{ text: `${lead}${quote(title, tail ? "," : "")}${tail ? ` ${tail}` : ""}.`.replace(/”\.$/, ".”") }];
  }
  const pubYear = [publisher, year].filter(Boolean).join(", ");
  if (bib) return [{ text: lead }, { text: title, italic: true }, { text: `.${pubYear ? ` ${pubYear}.` : ""}${web ? ` ${endPeriod(web)}` : ""}` }];
  return [
    { text: lead },
    { text: title, italic: true },
    { text: `${pubYear ? ` (${pubYear})` : ""}${locator ? `, ${locator}` : ""}${web ? `, ${web}` : ""}.` },
  ];
};
export const otherKind: KindModule = { build: otherCitation };
