import { normalizeDoi } from "../identifiers";
import type { Source } from "../types";
export const endPeriod = (text: string) => (text.endsWith(".") ? text : text + ".");
export const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** Text that ends in ".", "?" or "!", also inside closing quotation marks. */
export const endsInSign = (text: string) => /[.?!][”’"]*\s*$/.test(text);
/** The full stop after a title (or the name of a work) in italics: none when the title ends in a sign of its own. */
export const stopAfter = (title: string) => (endsInSign(title) ? "" : ".");
export const validHttpUrl = (value: string | undefined) => {
  if (!value?.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
};
// The last word of a title whose full stop belongs to the word: "U.S.A.", "a.m.", "Ph.D.", "Inc.". A word that is as often a plain one ("no")
// and a single capital ("Vitamin C.") are not here: there the full stop is read as the end of the sentence.
export const ABBREVIATION = /(?:^|[^\p{L}\p{N}.])(?:(?:\p{L}\.\s?)+\p{L}|(?:\p{Lu}\p{L}{0,2}\.)+\p{Lu}\p{L}{0,3})$/u;
const SHORT_WORD = /(?:^|[^\p{L}\p{N}])(?:et al|etc|vs|inc|ltd|plc|pty|corp|co|bros|assn|assoc|dept|univ|jr|sr|esq|mr|mrs|ms|dr|prof|rev|capt|lt|sgt|st|ave|blvd|rd|mt|ft|anon|feb|aug|sept|oct|nov|dec)$/iu;
/** A title as it stands before a comma: without a full stop that only ends its sentence, with the one of an abbreviation or an ellipsis. */
const withoutStop = (title: string) => {
  const text = title.replace(/[,\s]+$/, "");
  if (!text.endsWith(".") || /(?:\.\s?){3}$/.test(text)) return text;
  const words = text.replace(/[.,\s]+$/, "");
  return ABBREVIATION.test(words) || SHORT_WORD.test(words) ? words + "." : words;
};
// Straight marks count as a pair only around words, so the inches in 12" stay, also inside a pair: "The 12" Single".
const STRAIGHT_PAIR = /(^|[\s([/—–-])"((?:\d"(?=[^"]*[^"\s\d([/—–-]"(?![\p{L}\p{N}"]))|[^"])*[^"\s])"(?![\p{L}\p{N}"])/gu;
// A pair of curly marks. „Sein“ is stepped over, for its closing mark looks like an opening one.
const PAIR = /„[^„“”]*“|“((?:„[^„“”]*“|[^„“”])*)”/g;
/**
 * A title in quotation marks with the comma or full stop that follows it inside them; none after "?" or "!", and no second full stop.
 * Pairs of quotation marks in the title become single ones, and the ending goes inside those too: “On ‘Being,’”.
 */
export const quote = (title: string, ending: "," | "." | "") => {
  let text = withoutStop(title.replace(STRAIGHT_PAIR, "$1“$2”"));
  const last = [...text.matchAll(PAIR)].at(-1);
  const inner = last?.[1] !== undefined && text.endsWith(last[0]) ? "”" : "";
  if (inner) text = withoutStop(text.slice(0, -1));
  const sign = /[?!]$/.test(text) || (ending === "." && text.endsWith(".")) ? "" : ending;
  return `“${(text + sign + inner).trim().replace(PAIR, (all, words?: string) => (words === undefined ? all : `‘${words}’`))}”`;
};
export const end = (v: string) => {
  const text = v.replace(/[,\s]+$/, "").replace(/\.?\s*,[,\s]*\.$/, ".").replace(/([^.\s])\s+\.$/, "$1.").replace(/([^.])\.\.$/, "$1.");
  return text + stopAfter(text);
};
export const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
export const link = (s: Source) =>
  s.doi
    ? `https://doi.org/${normalizeDoi(s.doi) ?? s.doi.replace(/^https?:\/\/doi.org\//, "")}`
    : (s.url ?? "");
export const titleOf = (s: Source) => s.title.trim() || "[Untitled source]";
/** The kinds whose form has a Date box for `publishedDate`; the others show `year`. */
export const hasDateBox = (s: Pick<Source, "kind" | "medium">) =>
  s.kind === "newspaper" || s.kind === "interview" || (s.kind === "media" && s.medium?.toLowerCase() === "podcast");
/** Media whose form has a "Date" box for `eventDate`: every medium but podcast and film. */
export const hasEventDateBox = (s: Pick<Source, "kind" | "medium">) => s.kind === "media" && !["podcast", "film"].includes(s.medium?.toLowerCase() ?? "");
/** The date to print, as the form shows it: the fuller date an import keeps behind a Year box counts only while it says the same. */
export function printedDate(s: Source): string {
  const full = s.publishedDate?.trim() ?? "", year = s.year?.trim() ?? "";
  if (hasDateBox(s)) return full || year;
  if (hasEventDateBox(s) && s.eventDate?.trim()) return s.eventDate.trim();
  return !year || full === year || full.startsWith(`${year}-`) ? full || year : year;
}
/** A year, or a range of years ("2019–2022"). */
export const YEARS = /^\d{4}(?:[–-]\d{4})?$/;
/** The plain year wins; publishedDate supplies the year only when it is empty. */
export const yearOf = (s: Source) => s.year?.trim() || /^\d{4}/.exec(s.publishedDate?.trim() ?? "")?.[0] || "";
export function shortTitle(s: Source): string {
  if (s.shortTitle?.trim()) return s.shortTitle.trim();
  const colon = s.title.indexOf(": ");
  const question = s.title.indexOf("? ");
  const breaks = [colon, question].filter((index) => index >= 0);
  if (!breaks.length) return s.title.trim();
  const index = Math.min(...breaks);
  return s.title.slice(0, index + (s.title[index] === "?" ? 1 : 0)).trim();
}

export type ParsedDate = { year: number; month?: number; day?: number };
/** Reads yyyy, yyyy-mm or yyyy-mm-dd; null unless it is a real calendar date. */
export const parseDate = (value: string | undefined): ParsedDate | null => {
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec((value ?? "").trim());
  if (!match) return null;
  const year = Number(match[1]);
  if (year < 1) return null;
  if (match[2] === undefined) return { year };
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  if (match[3] === undefined) return { year, month };
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return { year, month, day };
};
/** Chicago's dates, "May 6, 2025", "February 2023" or "2025" (stored ones stay yyyy-mm-dd); the input comes back unchanged when it is not a real date. */
export const formatDate = (value: string): string => {
  const date = parseDate(value);
  if (!date) return value;
  if (date.month === undefined) return String(date.year);
  const month = monthNames[date.month - 1];
  return date.day === undefined ? `${month} ${date.year}` : `${month} ${date.day}, ${date.year}`;
};
