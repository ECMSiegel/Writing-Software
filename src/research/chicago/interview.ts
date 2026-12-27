import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { authors, joinNames, namesForRole } from "./names";
import { durationOf, eventPlaceOf, isUnpublished, mediumOf, periodicalKindOf } from "./fields";
import { endPeriod, formatDate, parseDate, quote, shortTitle, validHttpUrl } from "./text";

const interviewCitation = (
  s: Source,
  mode: CitationMode,
  locator: string,
): CitationPart[] | null => {
  const bib = mode === "bibliography";
  const place = eventPlaceOf(s);
  const when = parseDate(s.publishedDate);
  const interviewers = namesForRole(s, "interviewer");
  const by = joinNames(interviewers);
  const note = locator.trim();
  const name = authors(s, bib, mode === "short", "author", bib);

  if (isUnpublished(s)) {
    // An interview the writer did: the title is stored but not printed.
    if (!when || !name) return null;
    const where = [place, formatDate(s.publishedDate!.trim())].filter(Boolean).join(", ");
    if (mode === "short") return [{ text: `${name}, interview${note ? `, ${note}` : ""}.` }];
    if (bib) return [{ text: `${endPeriod(name)} Interview by ${endPeriod(by || "author")} ${where}.` }];
    return [{ text: `${name}, interview by ${by || "author"}, ${where}${note ? `, ${note}` : ""}.` }];
  }

  const title = s.title.trim();
  const container = s.container?.trim() ?? "";
  const publisher = s.publisher?.trim() ?? "";
  const medium = mediumOf(s);
  const duration = durationOf(s);
  const url = s.url?.trim() ?? "";
  // A printed magazine interview may carry just the month.
  const dated = when && when.month !== undefined && (when.day !== undefined || periodicalKindOf(s) === "magazine");
  if (!name || !title || !container || !dated || !by) return null;
  if (duration && !/^\d{1,2}(:[0-5]\d){1,2}$/.test(duration)) return null;
  if (url && !validHttpUrl(url)) return null;

  if (mode === "short") {
    if (medium) return [{ text: `${name}, interview${note ? `, ${note}` : ""}.` }];
    const short = shortTitle(s).trim() || title;
    return [{ text: `${name}, ${quote(short, note ? "," : ".")}${note ? ` ${note}.` : ""}` }];
  }
  const date = formatDate(s.publishedDate!.trim());
  const where = `${publisher ? `, ${publisher}` : ""}, ${date}`;
  if (bib) {
    const form = [medium ? medium[0].toUpperCase() + medium.slice(1) : "", duration].filter(Boolean).join(", ");
    return [
      { text: `${endPeriod(name)} ${quote(title, ".")} Interview by ${endPeriod(by)} ` },
      { text: container, italic: true },
      { text: `${where}.${form ? ` ${form}.` : ""}${url ? ` ${url}.` : ""}` },
    ];
  }
  const tail = [medium, duration, note, url].filter(Boolean).map((part) => `, ${part}`).join("");
  return [
    { text: `${name}, ${quote(title, ",")} interview by ${by}, ` },
    { text: container, italic: true },
    { text: `${where}${tail}.` },
  ];
};
export const interviewKind: KindModule = { build: interviewCitation };
