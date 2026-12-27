import type { Source } from "../types";
import type { CitationMode, CitationPart, KindModule } from "./types";
import { formatDate, parseDate } from "./text";
import { closeNote } from "./finish";
import { leadParts } from "./lead";
import { leadingName } from "./names";
// With no author and a site name, the bibliography credits the site and files the entry under it.
const siteAsAuthor = (s: Source): string => (!leadingName(s, true, false, true) && s.website?.trim() ? s.website.trim() : "");
const websiteCitation = (source: Source, mode: CitationMode, locator: string): CitationPart[] | null => {
  // A box holding only a space is empty. A full date in the typed year (Zotero, BibTeX @online) says more than the year alone;
  // one that is no calendar date (biblatex writes spring 2019 as 2019-21) does not.
  const year = source.year?.trim() ?? "";
  const published = source.publishedDate?.trim() ?? "";
  const s = { ...source, year: /^\d{4}$/.test(year) && published.startsWith(`${year}-`) && parseDate(published) ? published : year, accessed: source.accessed?.trim() };
  const bib = mode === "bibliography";
  const parts = leadParts(s, mode, locator);
  if (mode === "short") return parts;
  const site = bib ? siteAsAuthor(s) : "";
  if (site) parts.unshift({ text: /[.?!]$/.test(site) ? site + " " : site + ". " });
  // A website with no site name, date or access date gets no empty slot.
  const dated = s.year || s.publishedDate?.trim() ? formatDate(s.year || s.publishedDate!.trim()) : "";
  const accessed = s.accessed ? formatDate(s.accessed) : "";
  // Chicago 18 bibliography: an access date with no other date is its own capitalised sentence.
  const siteName = site ? "" : s.website?.trim();
  const websiteText = bib && !dated && accessed
    ? `${siteName ? siteName + (/[.?!]$/.test(siteName) ? " " : ". ") : ""}Accessed ${accessed}`
    : [siteName, dated || (s.accessed && "accessed " + accessed)].filter(Boolean).join(", ");
  if (websiteText) parts.push({ text: `${bib ? ". " : ", "}${websiteText}` });
  if (!bib && locator.trim()) parts.push({ text: `, ${locator.trim()}` });
  return closeNote(parts, s, bib);
};
export const websiteKind: KindModule = { build: websiteCitation, sortKey: (s) => siteAsAuthor(s) || undefined };
