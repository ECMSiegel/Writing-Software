import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { authors } from "./names";
import { archiveLocationOf, archiveOf, genreOf, isUnpublished, normalizeThesisGenre } from "./fields";
import { endPeriod, link, quote, shortTitle } from "./text";
// Only an ordinary capitalised first word is lowered; "PhD", "MA", "M.A.", "DPhil" keep their capitals.
const lowerFirst = (genre: string) =>
  /^[A-Z][a-z'’]*(\s|$)/.test(genre) ? genre.charAt(0).toLowerCase() + genre.slice(1) : genre;
const upperFirst = (genre: string) => genre.charAt(0).toUpperCase() + genre.slice(1);
const thesisCitation = (
  s: Source,
  mode: CitationMode,
  locator: string,
): CitationPart[] | null => {
  const bib = mode === "bibliography";
  const title = s.title.trim();
  const institution = s.institution?.trim() ?? "";
  // The plain year wins; publishedDate supplies the year only when it is empty.
  const year = s.year?.trim() || /^\d{4}/.exec(s.publishedDate?.trim() ?? "")?.[0] || "";
  const genre = normalizeThesisGenre(genreOf(s));
  if (!title || !institution || !/^\d{4}$/.test(year) || !genre) return null;
  const name = authors(s, bib, mode === "short", "author", bib);
  if (!name) return null;
  if (mode === "short") {
    const short = shortTitle(s).trim() || title;
    return [{ text: `${name}, ${quote(short, locator ? "," : ".")}${locator ? ` ${locator}.` : ""}` }];
  }
  const archive = archiveOf(s), number = archiveLocationOf(s);
  const database = isUnpublished(s) ? "" : archive ? (number ? `${archive} (${number})` : archive) : link(s);
  if (bib)
    return [{ text: `${endPeriod(name)} ${quote(title, ".")} ${upperFirst(genre)}, ${institution}, ${year}.${database ? ` ${endPeriod(database)}` : ""}` }];
  const tail = [locator, database].filter(Boolean).map((part) => `, ${part}`).join("");
  return [{ text: `${name}, ${quote(title, "")} (${lowerFirst(genre)}, ${institution}, ${year})${tail}.` }];
};
export const thesisKind: KindModule = { build: thesisCitation };
