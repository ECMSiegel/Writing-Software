import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { chicagoDate } from "./text";
import { closeNote } from "./finish";
import { leadParts } from "./lead";
const websiteCitation = (s: Source, mode: CitationMode, locator: string): CitationPart[] | null => {
  const bib = mode === "bibliography";
  const parts = leadParts(s, mode, locator);
  if (mode === "short") return parts;
  // A website with no site name, date or access date gets no empty slot.
  const dated = s.year || s.publishedDate?.trim() ? chicagoDate(s.year || s.publishedDate!.trim()) : "";
  const accessed = s.accessed ? chicagoDate(s.accessed) : "";
  // Chicago 18 bibliography: an access date with no other date is its own capitalised sentence.
  const websiteText = bib && !dated && accessed
    ? `${s.website?.trim() ? s.website.trim() + (/[.?!]$/.test(s.website.trim()) ? " " : ". ") : ""}Accessed ${accessed}`
    : [s.website, dated || (s.accessed && "accessed " + accessed)].filter(Boolean).join(", ");
  if (websiteText) parts.push({ text: `${bib ? ". " : ", "}${websiteText}` });
  return closeNote(parts, s, bib);
};
export const websiteKind: KindModule = { build: websiteCitation };
