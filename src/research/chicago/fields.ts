import type { Source } from "../types";
import { rawText } from "./csl";
import { monthNames, parseDate } from "./text";

// Each reader: the typed Source field if not blank, else the old raw cslData key, so projects imported
// before 0.6.0 print as they did. reportNumberOf, articleNumberOf and sectionOf read the typed field only.
const typed = (value: string | undefined) => value?.trim() ?? "";
const typedOrRaw = (value: string | undefined, s: Source, key: string) => typed(value) || rawText(s, key);

export const genreOf = (s: Source) => typedOrRaw(s.genre, s, "genre");
export const archiveOf = (s: Source) => typedOrRaw(s.archive, s, "archive");
export const archiveLocationOf = (s: Source) => typedOrRaw(s.archiveLocation, s, "archive_location");
export const mediumOf = (s: Source) => typedOrRaw(s.medium, s, "medium");
export const durationOf = (s: Source) => typedOrRaw(s.duration, s, "dimensions");
export const eventPlaceOf = (s: Source) => typedOrRaw(s.eventPlace, s, "event-place");

const rawEventDate = (s: Source): string => {
  const value = s.cslData?.["event-date"];
  if (typeof value === "string") {
    const [, name, year] = /^(\w+) (\d{4})$/.exec(value.trim()) ?? [];
    const month = monthNames.indexOf(name) + 1;
    return month ? `${year}-${String(month).padStart(2, "0")}` : "";
  }
  const parts = (value as { "date-parts"?: unknown } | null | undefined)?.["date-parts"];
  if (!Array.isArray(parts) || parts.length !== 1 || !Array.isArray(parts[0])) return "";
  const date: unknown[] = parts[0];
  if ((date.length !== 2 && date.length !== 3) || !date.every(Number.isInteger)) return "";
  const text = date.map((part, i) => String(part).padStart(i ? 2 : 4, "0")).join("-");
  return parseDate(text) ? text : "";
};
export const eventDateOf = (s: Source) => typed(s.eventDate) || rawEventDate(s);

export const periodicalKindOf = (s: Source): "newspaper" | "magazine" =>
  s.periodicalKind ?? (rawText(s, "type") === "article-magazine" ? "magazine" : "newspaper");

export const reportNumberOf = (s: Source) => typed(s.reportNumber);
export const articleNumberOf = (s: Source) => typed(s.articleNumber);
export const sectionOf = (s: Source) => typed(s.section);
export const isUnpublished = (s: Source) => s.unpublished === true;

/** "PhD thesis" gives "PhD diss.", "Master's thesis" gives "master's thesis"; anything else stays as typed. */
export const normalizeThesisGenre = (text: string) => {
  const clean = text.trim();
  return /^ph\.?d/i.test(clean) ? "PhD diss." : /master/i.test(clean) ? "master's thesis" : clean;
};
