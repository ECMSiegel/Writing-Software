import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { closeNote } from "./finish";
import { leadParts } from "./lead";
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
  parts.push({ text: bib ? ". " : ", " });
  parts.push({ text: journalName, italic: true });
  parts.push({
    text: `${s.volume ? " " + s.volume : ""}${s.issue ? ", no. " + s.issue : ""}${year ? " (" + year + ")" : ""}${(bib ? s.pages : locator) ? ": " + (bib ? s.pages : locator) : ""}`,
  });
  return closeNote(parts, s, bib);
};
export const journalKind: KindModule = { build: journalCitation };
