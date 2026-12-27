import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { authors } from "./names";
import { archiveLocationOf, archiveOf, genreOf, isUnpublished } from "./fields";
import { endPeriod, formatDate, link, printedDate, quote, shortTitle, stopAfter, upperFirst, yearOf } from "./text";
// A first word with a capital after its first letter ("NASA", "PhD", "M.A.") keeps its capitals, and so does one cut short ("Dr. King speech").
const lowerFirst = (text: string) => (/^\S+(?:\p{Lu}|\.\s)/u.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1));
// Any other kind of source: only a title is needed. Three shapes -- in a container, a described unpublished work, or book-like.
const otherCitation = (s: Source, mode: CitationMode, locator: string): CitationPart[] | null => {
  const bib = mode === "bibliography";
  const title = s.title.trim();
  if (!title) return null;
  const container = s.container?.trim() ?? "";
  const publisher = s.publisher?.trim() ?? "";
  const genre = genreOf(s);
  const year = yearOf(s);
  const name = authors(s, bib, mode === "short", "author", bib);
  const described = !container && !publisher && (genre !== "" || isUnpublished(s));
  const bookLike = !container && !described;
  if (mode === "short") {
    const short = shortTitle(s).trim() || title;
    const lead = name ? `${name}, ` : "";
    if (bookLike) return [{ text: lead }, { text: short, italic: true }, { text: locator ? `, ${locator}.` : stopAfter(short) }];
    return [{ text: `${lead}${quote(short, locator ? "," : ".")}${locator ? ` ${locator}.` : ""}` }];
  }
  const web = link(s);
  // What follows the name of a work in a note, up to the closing full stop.
  const close = (work: string, tail: string) => (tail ? `${tail}.` : stopAfter(work));
  const lead = name ? (bib ? `${endPeriod(name)} ` : `${name}, `) : "";
  if (container) {
    const date = formatDate(printedDate(s));
    if (bib)
      return [{ text: `${lead}${quote(title, ".")} ` }, { text: container, italic: true }, { text: `${date ? `, ${date}.` : stopAfter(container)}${web ? ` ${endPeriod(web)}` : ""}` }];
    return [
      { text: `${lead}${quote(title, ",")} ` },
      { text: container, italic: true },
      { text: close(container, `${date ? `, ${date}` : ""}${locator ? `, ${locator}` : ""}${web ? `, ${web}` : ""}`) },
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
    return [{ text: `${lead}${quote(title, tail ? "," : ".")}${tail ? ` ${tail}.`.replace(/([^.?!])”\.$/, "$1.”").replace(/([.?!]”)\.$/, "$1") : ""}` }];
  }
  const pubYear = [publisher, year].filter(Boolean).join(", ");
  if (bib) return [{ text: lead }, { text: title, italic: true }, { text: `${stopAfter(title)}${pubYear ? ` ${endPeriod(pubYear)}` : ""}${web ? ` ${endPeriod(web)}` : ""}` }];
  return [
    { text: lead },
    { text: title, italic: true },
    { text: close(title, `${pubYear ? ` (${pubYear})` : ""}${locator ? `, ${locator}` : ""}${web ? `, ${web}` : ""}`) },
  ];
};
export const otherKind: KindModule = { build: otherCitation };
