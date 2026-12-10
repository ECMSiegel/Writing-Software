import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { authors, namesForRole } from "./names";
import { oneStructuredAuthor, raw, rawText } from "./csl";
import { chicagoDate, endPeriod, quote, validHttpUrl, validIsoDate } from "./text";
const interviewCitation = (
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
  const publisher = s.publisher?.trim() ?? "";
  const date = s.publishedDate?.trim() ?? "";
  const interviewers = namesForRole(s, "interviewer");
  const duration = rawText(s, "dimensions");
  if (csl.type !== "interview" || rawText(s, "medium") !== "audio" || !/^\d{1,2}:[0-5]\d$/.test(duration) || interviewers.length !== 1 || !container || !publisher || !validIsoDate(date) || !validHttpUrl(s.url) || s.doi || (mode === "full" && locator.trim())) return null;
  const displayName = bib ? authors(s, true, false, "author", true) : mode === "short" ? authors(s, false, true) : author;
  if (!displayName) return null;
  const formattedDate = chicagoDate(date);
  if (bib) return [
    { text: `${endPeriod(displayName)} ${quote(title, ".")} Interview by ${interviewers[0]}. ` },
    { text: container, italic: true },
    { text: `, ${publisher}, ${formattedDate}. Audio, ${duration}. ${s.url!.trim()}.` },
  ];
  if (mode === "short") return [{ text: `${displayName}, interview${locator ? `, ${locator}` : ""}.` }];
  return [
    { text: `${displayName}, ${quote(title, ",")} interview by ${interviewers[0]}, ` },
    { text: container, italic: true },
    { text: `, ${publisher}, ${formattedDate}, audio, ${duration}, ${s.url!.trim()}.` },
  ];
};
export const interviewKind: KindModule = { build: interviewCitation };
