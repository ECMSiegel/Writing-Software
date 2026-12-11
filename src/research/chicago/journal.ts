import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { closeNote } from "./finish";
import { leadParts } from "./lead";
import { articleNumberOf } from "./fields";
// A hyphen between two digits (spaces allowed) prints as an en dash; anything else prints as typed.
export const pageRange = (pages: string): string => pages.replace(/(\d)\s*-\s*(\d)/g, "$1\u2013$2");
const journalCitation = (s: Source, mode: CitationMode, locator: string): CitationPart[] | null => {
  const bib = mode === "bibliography",
    short = mode === "short";
  // A journal's name is its journal field, or the container title when only that is filled in.
  const journalName = s.journal?.trim() ? s.journal : s.container ?? "";
  if (!short && !journalName.trim()) return null;
  const parts = leadParts(s, mode, locator);
  if (short) return parts;
  // The plain year wins; publishedDate supplies the year only when it is empty.
  const year = s.year || /^\d{4}/.exec(s.publishedDate?.trim() ?? "")?.[0] || "";
  // A locator wins in a note, pages win in a bibliography; with neither, the article number prints.
  const place = (bib ? pageRange(s.pages ?? "") : locator) || (articleNumberOf(s) ? `article ${articleNumberOf(s)}` : "");
  parts.push({ text: bib ? ". " : ", " });
  parts.push({ text: journalName, italic: true });
  parts.push({
    text: `${s.volume ? " " + s.volume : ""}${s.issue ? ", no. " + s.issue : ""}${year ? " (" + year + ")" : ""}${place ? ": " + place : ""}`,
  });
  return closeNote(parts, s, bib);
};
export const journalKind: KindModule = { build: journalCitation };
