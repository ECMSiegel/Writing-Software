import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { authors } from "./names";
import { oneStructuredAuthor, raw, rawText } from "./csl";
import { endPeriod, quote } from "./text";
const thesisCitation = (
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
  const archive = rawText(s, "archive");
  const number = rawText(s, "archive_location");
  const year = s.year?.trim() ?? "";
  const institution = s.institution?.trim() ?? "";
  if (csl.type !== "thesis" || rawText(s, "genre") !== "PhD diss." || archive !== "ProQuest" || !number || !/^\d{4}$/.test(year) || !institution || s.doi || s.url) return null;
  const displayName = bib ? authors(s, true, false, "author", true) : mode === "short" ? authors(s, false, true) : author;
  if (!displayName) return null;
  return [{ text: bib
    ? `${endPeriod(displayName)} ${quote(title, ".")} PhD diss., ${institution}, ${year}. ProQuest (${number}).`
    : mode === "short"
      ? `${displayName}, ${quote(short, locator ? "," : ".")}${locator ? ` ${locator}.` : ""}`
      : `${displayName}, ${quote(title, "")} (PhD diss., ${institution}, ${year}),${locator ? ` ${locator},` : ""} ProQuest (${number}).` }];
};
export const thesisKind: KindModule = { build: thesisCitation };
