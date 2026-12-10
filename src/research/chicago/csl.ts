import type { Source } from "../types";
import { monthNames } from "./text";
import { authors } from "./names";
export const raw = (s: Source): Record<string, unknown> => s.cslData ?? {};
export const rawText = (s: Source, key: string): string => {
  const value = raw(s)[key];
  return typeof value === "string" ? value.trim() : "";
};
export const oneStructuredAuthor = (s: Source) => {
  const found = s.creators?.filter((creator) => creator.role === "author") ?? [];
  if (found.length !== 1) return "";
  const person = found[0];
  return person.literal?.trim() || [[person.given?.trim(), person.family?.trim()].filter(Boolean).join(" "), person.suffix?.trim()].filter(Boolean).join(" ");
};
export const rawMonthYear = (value: unknown) => {
  if (typeof value === "string") {
    const match = /^(January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})$/.exec(value.trim());
    return match ? `${match[1]} ${match[2]}` : "";
  }
  if (!value || typeof value !== "object" || !Array.isArray((value as { "date-parts"?: unknown })["date-parts"])) return "";
  const parts = (value as { "date-parts": unknown[] })["date-parts"];
  if (parts.length !== 1 || !Array.isArray(parts[0]) || parts[0].length !== 2) return "";
  const [year, month] = parts[0];
  if (!Number.isInteger(year) || Number(year) < 1 || Number(year) > 9999 || !Number.isInteger(month) || Number(month) < 1 || Number(month) > 12) return "";
  return `${monthNames[Number(month) - 1]} ${year}`;
};
/** The author name a qualified kind prints: bibliography inverted, short note surname, else the one structured author. */
export const displayName = (s: Source, mode: "full" | "short" | "bibliography", author: string) =>
  mode === "bibliography" ? authors(s, true, false, "author", true) : mode === "short" ? authors(s, false, true) : author;
