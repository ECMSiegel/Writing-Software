import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { closeNote } from "./finish";
import { leadParts } from "./lead";
import { articleNumberOf } from "./fields";
import { yearOf } from "./text";
// A hyphen between two digits (spaces allowed) prints as an en dash; anything else prints as typed.
export const pageRange = (pages: string): string => pages.replace(/(\d)\s*-\s*(\d)/g, "$1\u2013$2");
const journalCitation = (s: Source, mode: CitationMode, locator: string): CitationPart[] | null => {
  const bib = mode === "bibliography",
    short = mode === "short";
  // A journal's name is its journal field, or the container title when there is no such field: an emptied one stays empty.
  const journalName = (s.journal ?? s.container)?.trim() || "";
  if (!short && !journalName) return null;
  const parts = leadParts(s, mode, locator);
  if (short) return parts;
  const year = yearOf(s);
  const volume = s.volume?.trim();
  const issue = s.issue?.trim();
  // A locator wins in a note, pages win in a bibliography; with neither, the article number prints.
  const place = (bib ? pageRange(s.pages?.trim() ?? "") : locator) || (articleNumberOf(s) ? `article ${articleNumberOf(s)}` : "");
  parts.push({ text: bib ? ". " : ", " });
  parts.push({ text: journalName, italic: true });
  parts.push({
    text: `${volume ? " " + volume : ""}${issue ? ", no. " + issue : ""}${year ? " (" + year + ")" : ""}${place ? ": " + place : ""}`,
  });
  return closeNote(parts, s, bib);
};
export const journalKind: KindModule = { build: journalCitation };
