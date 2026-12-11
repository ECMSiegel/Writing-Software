import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { chicagoDate } from "./text";
import { closeNote } from "./finish";
import { leadParts } from "./lead";
import { leadingName } from "./names";
// With no author and a site name, the bibliography credits the site and files the entry under it.
const siteAsAuthor = (s: Source): string => (!leadingName(s, true, false, true) && s.website?.trim() ? s.website.trim() : "");
const websiteCitation = (s: Source, mode: CitationMode, locator: string): CitationPart[] | null => {
  const bib = mode === "bibliography";
  const parts = leadParts(s, mode, locator);
  if (mode === "short") return parts;
  const site = bib ? siteAsAuthor(s) : "";
  if (site) parts.unshift({ text: /[.?!]$/.test(site) ? site + " " : site + ". " });
  // A website with no site name, date or access date gets no empty slot.
  const dated = s.year || s.publishedDate?.trim() ? chicagoDate(s.year || s.publishedDate!.trim()) : "";
  const accessed = s.accessed ? chicagoDate(s.accessed) : "";
  // Chicago 18 bibliography: an access date with no other date is its own capitalised sentence.
  const siteName = site ? "" : s.website;
  const websiteText = bib && !dated && accessed
    ? `${siteName?.trim() ? siteName.trim() + (/[.?!]$/.test(siteName.trim()) ? " " : ". ") : ""}Accessed ${accessed}`
    : [siteName, dated || (s.accessed && "accessed " + accessed)].filter(Boolean).join(", ");
  if (websiteText) parts.push({ text: `${bib ? ". " : ", "}${websiteText}` });
  return closeNote(parts, s, bib);
};
export const websiteKind: KindModule = { build: websiteCitation, sortKey: (s) => siteAsAuthor(s) || undefined };
