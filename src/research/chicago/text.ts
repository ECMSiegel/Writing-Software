import { normalizeDoi } from "../identifiers";
import type { Source } from "../types";
export const endPeriod = (text: string) => (text.endsWith(".") ? text : text + ".");
export const quotedChapterTitle = (title: string, ending: "," | ".") => {
  const clean = title.replace(/\.$/, "");
  return `“${clean}${/[?!]$/.test(clean) ? "" : ending}”`;
};
export const validHttpUrl = (value: string | undefined) => {
  if (!value?.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
};
export const validIsoDate = (value: string | undefined) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return false;
  const [year, month, day] = value.trim().split("-").map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  return check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day;
};
export const quote = (title: string, ending: "," | "." | "") => {
  const clean = title.trim().replace(/[.,]+$/, "");
  return `“${clean}${/[?!]$/.test(clean) ? "" : ending}”`;
};
export const end = (v: string) => v.replace(/[.,\s]+$/, "") + ".";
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
/** Chicago writes full dates as "March 4, 2025"; stored dates stay yyyy-mm-dd. */
export const chicagoDate = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  const month = match ? monthNames[Number(match[2]) - 1] : undefined;
  return match && month ? `${month} ${Number(match[3])}, ${match[1]}` : value;
};
export const link = (s: Source) =>
  s.doi
    ? `https://doi.org/${normalizeDoi(s.doi) ?? s.doi.replace(/^https?:\/\/doi.org\//, "")}`
    : (s.url ?? "");
export function shortTitle(s: Source): string {
  if (s.shortTitle?.trim()) return s.shortTitle.trim();
  const colon = s.title.indexOf(": ");
  const question = s.title.indexOf("? ");
  const breaks = [colon, question].filter((index) => index >= 0);
  if (!breaks.length) return s.title;
  const index = Math.min(...breaks);
  return s.title.slice(0, index + (s.title[index] === "?" ? 1 : 0));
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
/** "May 6, 2025", "February 2023" or "2025"; the input comes back unchanged when it is not a real date. */
export const formatDate = (value: string): string => {
  const date = parseDate(value);
  if (!date) return value;
  if (date.month === undefined) return String(date.year);
  const month = monthNames[date.month - 1];
  return date.day === undefined ? `${month} ${date.year}` : `${month} ${date.day}, ${date.year}`;
};
