import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { authors } from "./names";
import { oneStructuredAuthor, raw } from "./csl";
import { chicagoDate, endPeriod, quote, validHttpUrl, validIsoDate } from "./text";
const newspaperCitation = (
  s: Source,
  mode: CitationMode,
  locator: string,
): CitationPart[] | null => {
  const csl = raw(s);
  const author = oneStructuredAuthor(s);
  const title = s.title.trim();
  const short = s.shortTitle?.trim() ?? "";
  const bib = mode === "bibliography";
  if (!author || !title || !short) return null;
  const container = s.container?.trim() ?? "";
  const date = s.publishedDate?.trim() ?? "";
  if (csl.type !== "article-newspaper" || !container || !validIsoDate(date) || !validHttpUrl(s.url) || s.doi) return null;
  const displayName = bib ? authors(s, true, false, "author", true) : mode === "short" ? authors(s, false, true) : author;
  if (!displayName) return null;
  const formattedDate = chicagoDate(date);
  if (bib) return [
    { text: `${endPeriod(displayName)} ${quote(title, ".")} ` },
    { text: container, italic: true },
    { text: `, ${formattedDate}. ${s.url!.trim()}.` },
  ];
  if (mode === "short") return [{ text: `${displayName}, ${quote(short, locator ? "," : ".")}${locator ? ` ${locator}.` : ""}` }];
  return [
    { text: `${displayName}, ${quote(title, ",")} ` },
    { text: container, italic: true },
    { text: `, ${formattedDate}${locator.trim() ? `, ${locator.trim()}` : ""}, ${s.url!.trim()}.` },
  ];
};
export const newspaperKind: KindModule = { build: newspaperCitation };
