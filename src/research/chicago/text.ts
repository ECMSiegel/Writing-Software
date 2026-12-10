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
