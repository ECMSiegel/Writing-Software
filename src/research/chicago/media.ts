import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { authors } from "./names";
import { oneStructuredAuthor, raw, rawMonthYear, rawText } from "./csl";
import { endPeriod, quote, validHttpUrl } from "./text";
const mediaCitation = (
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
  const eventPlace = rawText(s, "event-place");
  const eventDate = rawMonthYear(csl["event-date"]);
  const genre = rawText(s, "genre");
  const event = s.event?.trim() || genre;
  const duration = rawText(s, "dimensions");
  if (csl.type !== "speech" || genre !== "TED Talk" || rawText(s, "medium") !== "video" || !/^[1-9]\d* min\., (?:[0-5]?\d) sec\.$/.test(duration) || !eventPlace || !eventDate || !validHttpUrl(s.url) || s.doi || (mode === "full" && locator.trim())) return null;
  const displayName = bib ? authors(s, true, false, "author", true) : mode === "short" ? authors(s, false, true) : author;
  if (!displayName) return null;
  return [{ text: bib
    ? `${endPeriod(displayName)} ${quote(title, ".")} ${event}, ${eventPlace}, ${eventDate}. Video, ${duration} ${s.url!.trim()}.`
    : mode === "short"
      ? `${displayName}, ${quote(short, locator ? "," : ".")}${locator ? ` ${locator}.` : ""}`
      : `${displayName}, ${quote(title, ",")} ${event}, ${eventPlace}, ${eventDate}, ${duration}, ${s.url!.trim()}.` }];
};
export const mediaKind: KindModule = { build: mediaCitation };
