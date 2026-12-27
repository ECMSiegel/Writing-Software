import { reviewSourceImport, type SourceImportReview } from "./sourceMerge";
import type { SourceCreator } from "./types";
import type { Source } from "./types";
import type { SourceDraft } from "./lookup";
import { normalizeThesisGenre } from "./chicago/fields";
import { hasDateBox, hasEventDateBox } from "./chicago/text";

export type CslImportResult = {
  sources: SourceDraft[];
  existingSources: Source[];
  review: SourceImportReview;
  skipped: Record<string, number>;
  warnings: string[];
};

type CslItem = Record<string, unknown>;
const knownTypes: Record<string, Source["kind"]> = {
  book: "book",
  "article-journal": "journal",
  "article-magazine": "newspaper",
  "article-newspaper": "newspaper",
  chapter: "chapter", thesis: "thesis", report: "report", paper: "conference",
  "paper-conference": "conference", interview: "interview", broadcast: "media",
  motion_picture: "media", song: "media", speech: "media",
  webpage: "website",
  post: "website",
  "post-weblog": "website",
};
const first = (value: unknown): unknown => Array.isArray(value) ? value[0] : value;
const string = (value: unknown): string | undefined =>
  typeof value === "string" || typeof value === "number" ? String(value) : undefined;
/**
 * The parts of a CSL name. Zotero writes a particle apart: one that belongs to the family name ("de" Beauvoir) goes
 * before it, one that is dropped with the first name ("Johann Wolfgang von" Goethe) goes after that.
 */
const nameParts = (name: Record<string, unknown>): Pick<SourceCreator, "given" | "family" | "literal" | "suffix"> => {
  const part = (key: string) => string(name[key])?.trim() ?? "";
  const beside = (before: string, after: string) => before && after ? `${before}${/['’-]$/.test(before) ? "" : " "}${after}` : before || after;
  const [given, dropped] = [part("given"), part("dropping-particle")];
  let family = beside(part("non-dropping-particle"), part("family"));
  if (!given) family = beside(dropped, family);
  const parts = { given: given && beside(given, dropped), family, literal: part("literal"), suffix: part("suffix") };
  return Object.fromEntries(Object.entries(parts).filter(([, value]) => value));
};
const authors = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return value.flatMap((candidate) => {
    if (!candidate || typeof candidate !== "object") return [];
    const { given, family, literal } = nameParts(candidate as Record<string, unknown>);
    const full = given && family ? `${given} ${family}` : literal || family || given;
    return full ? [full] : [];
  });
};
/**
 * A name as RIS and EndNote write it: "Family, Given, Suffix". One without a comma, or with one at its end, is an
 * organisation and stays whole; "University of California,, Berkeley" is EndNote's way to write its own comma.
 * `unsure` collects the names of several words that had no comma: a person may have been meant.
 */
export function taggedName(value: string, unsure: Set<string>): Pick<SourceCreator, "given" | "family" | "literal" | "suffix"> {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.includes(",,")) return { literal: text.replace(",,", ",") };
  const [family, ...rest] = text.split(",").map((part) => part.trim());
  if (!rest.some(Boolean)) {
    if (!rest.length && family.includes(" ")) unsure.add(family);
    return { literal: family };
  }
  const suffix = rest.length > 1 && /^(?:Jr|Sr|II|III|IV)\.?$/i.test(rest.at(-1)!) ? rest.pop() : undefined;
  return { family, given: rest.join(", "), ...(suffix ? { suffix } : {}) };
}
export function unsureNames(names: Set<string>): string[] {
  if (!names.size) return [];
  const [shown, more] = [[...names].slice(0, 10).join("; "), names.size - 10];
  return [`Names without a comma were kept whole, as organisations are written: ${shown}${more > 0 ? `; and ${more} more` : ""}. Correct any that is a person after importing.`];
}
/** What the RIS and EndNote readers leave out, in the order the preview names it. */
const UNREAD = ["edition", "translator or series editor", "full date", "date of access", "journal name", "the second line of a title"] as const;
export type Unread = (typeof UNREAD)[number];
/** The kinds in `found` as one warning; none, no warning. */
export function unreadFields(found: Set<Unread>): string[] {
  const kinds = UNREAD.filter((kind) => found.has(kind));
  return kinds.length ? [`Not read from this file: ${kinds.join(", ")}. Add what you need to the sources after importing.`] : [];
}
/** A date that says more than the year, which is all these readers take of it ("n.d." and a month or day of 00 say nothing). */
export const moreThanYear = (dates: string[]): boolean =>
  dates.some((date) => /[\p{L}\p{N}]/u.test(date.replace(/\b\d{4}\b/, "").replace(/\bn\.?\s?d\b|\b0+\b/gi, "")));
const yearValue = (value: unknown): string | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const date = value as Record<string, unknown>;
  const [part, last] = Array.isArray(date["date-parts"]) ? date["date-parts"] as unknown[] : [];
  const year = (Array.isArray(part) ? string(part[0]) : string(date.raw) ?? string(date.literal))?.trim();
  // A range (a set of volumes published over several years) keeps both years, as they would be typed.
  const end = Array.isArray(last) ? string(last[0])?.trim() : undefined;
  return year && Number(end) > Number(year) ? `${year}–${end}` : year || undefined;
};
// A CSL date as yyyy, yyyy-mm or yyyy-mm-dd, from date-parts or a raw string that already has that shape.
const partialDate = (value: unknown): string | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const date = value as Record<string, unknown>;
  const part = Array.isArray(date["date-parts"]) ? (date["date-parts"] as unknown[])[0] : undefined;
  if (Array.isArray(part)) {
    const [year, month, day] = part.map((item) => string(item));
    if (!year) return undefined;
    if (!month) return year.padStart(4, "0");
    if (!day) return `${year.padStart(4, "0")}-${month.padStart(2, "0")}`;
    return `${year.padStart(4, "0")}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  const raw = string(date.raw)?.trim();
  return raw && /^\d{4}(-\d{2}(-\d{2})?)?$/.test(raw) ? raw : undefined;
};
// A whole day, asked of the date as it stands and then of its raw string alone.
const accessedValue = (value: unknown): string | undefined => {
  const day = (date: unknown) => { const text = partialDate(date); return text && /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : undefined; };
  return day(value) ?? day({ raw: (value as Record<string, unknown> | null | undefined)?.raw });
};
const creators = (item: CslItem): SourceCreator[] =>
  ["author", "editor", "translator", "interviewer", "director", "composer"].flatMap((role) => {
    const entries = item[role];
    if (!Array.isArray(entries)) return [];
    return entries.flatMap((entry) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
      const fields = nameParts(entry as Record<string, unknown>);
      return Object.keys(fields).length ? [{ role, ...fields }] : [];
    });
  });

export function parseCslJson(text: string, existing: Source[]): CslImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("This file is not a CSL JSON export from Zotero.");
  }
  const items = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { items?: unknown }).items)
      ? (parsed as { items: unknown[] }).items
      : null;
  if (!items) throw new Error("This file is not a CSL JSON export from Zotero.");

  const sources: SourceDraft[] = [];
  const skipped: Record<string, number> = {};
  const warnings: string[] = [];
  for (const value of items) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      skipped.invalid = (skipped.invalid ?? 0) + 1;
      warnings.push("A CSL item was skipped because it was not an object.");
      continue;
    }
    const item = value as CslItem;
    const type = string(item.type) ?? "unknown";
    const kind = Object.hasOwn(knownTypes, type) ? knownTypes[type] : "other";
    if (kind === "other") warnings.push(`“${string(first(item.title)) ?? type}” uses ${type}; it is filed as Other and printed in a general form. Check it before citing.`);
    const title = string(first(item.title))?.trim();
    if (!title) {
      skipped.invalid = (skipped.invalid ?? 0) + 1;
      warnings.push(`A ${type} item was skipped because it had no title.`);
      continue;
    }
    const itemAuthors = authors(item.author);
    const cslId = string(item.id);
    const doi = string(item.DOI);
    const text = (key: string): string | undefined => string(first(item[key]))?.trim() || undefined;
    const number = text("number");
    // CSL, Zotero, RIS and EndNote name a thesis's university as its publisher.
    const institution = string(item.institution) ?? (kind === "thesis" ? text("publisher") : undefined);
    const issued = accessedValue(item.issued) ?? (partialDate(item.issued)?.length === 7 ? partialDate(item.issued) : undefined);
    const details: Partial<SourceDraft> = {
      ...(number && kind === "report" ? { reportNumber: number } : {}),
      ...(number && type === "article-journal" ? { articleNumber: number } : {}),
      ...(number && kind === "media" ? { episode: number } : {}),
      ...(kind === "media" && text("collection-number") ? { season: text("collection-number") } : {}),
      ...(text("genre") ? { genre: kind === "thesis" ? normalizeThesisGenre(text("genre")!) : text("genre") } : {}),
      ...(text("medium") ? { medium: text("medium") } : {}),
      ...(text("dimensions") ? { duration: text("dimensions") } : {}),
      ...(text("archive") ? { archive: text("archive") } : {}),
      ...(text("archive_location") ? { archiveLocation: text("archive_location") } : {}),
      ...(text("event-place") ? { eventPlace: text("event-place") } : {}),
      ...(partialDate(item["event-date"]) ? { eventDate: partialDate(item["event-date"]) } : {}),
      ...(text("section") ? { section: text("section") } : {}),
      ...(text("status") ? { status: text("status") } : {}),
      ...(partialDate(item["original-date"]) ? { originalDate: partialDate(item["original-date"]) } : {}),
      ...(type === "article-magazine" ? { periodicalKind: "magazine" as const } : {}),
    };
    const draft: SourceDraft = {
      kind,
      title,
      cslData: item,
      creators: creators(item),
      ...(string(item.edition) ? { edition: string(item.edition) } : {}),
      ...(string(first(item["container-title"])) ? { container: string(first(item["container-title"])) } : {}),
      ...(institution ? { institution } : {}),
      ...(string(item["event-title"]) ? { event: string(item["event-title"]) } : {}),
      ...(issued ? { publishedDate: issued } : {}),
      authors: itemAuthors,
      lookupNote: "Imported from Zotero",
      ...(cslId ? { cslId } : {}),
      ...(string(first(item["title-short"])) ? { shortTitle: string(first(item["title-short"])) } : {}),
      ...(string(item.publisher) ? { publisher: string(item.publisher) } : {}),
      ...(yearValue(item.issued) ? { year: yearValue(item.issued) } : {}),
      ...(kind === "journal" && string(first(item["container-title"])) ? { journal: string(first(item["container-title"])) } : {}),
      ...(kind === "website" && string(first(item["container-title"])) ? { website: string(first(item["container-title"])) } : {}),
      ...(string(item.volume) ? { volume: string(item.volume) } : {}),
      ...(string(item.issue) ? { issue: string(item.issue) } : {}),
      ...(string(item.page) ? { pages: string(item.page) } : {}),
      ...(doi ? { doi } : {}),
      ...(string(item.ISBN)?.trim().split(/\s+/)[0] ? { isbn: string(item.ISBN)!.trim().split(/\s+/)[0] } : {}),
      ...(string(item.URL) ? { url: string(item.URL) } : {}),
      ...(accessedValue(item.accessed) ? { accessed: accessedValue(item.accessed) } : {}),
      ...details,
    };
    // Where the form has a Date box, it starts with the issued date: the box is what prints, and what Chicago asks for.
    const when = issued ?? yearValue(item.issued);
    if (when && hasDateBox(draft)) draft.publishedDate = when;
    if (when && hasEventDateBox(draft)) draft.eventDate ??= when;
    sources.push(draft);
  }
  const review = reviewSourceImport(sources, existing);
  return { sources, existingSources: existing, skipped, warnings: [...warnings, ...review.warnings], review };
}

/** How the other readers end: their records read as CSL-JSON, with what each skipped and its own warnings first. */
export function importCslItems(items: CslItem[], existing: Source[], note: string, invalid: number, warnings: string[]): CslImportResult {
  const result = parseCslJson(JSON.stringify(items), existing);
  for (const source of result.sources) source.lookupNote = note;
  if (invalid) result.skipped.invalid = (result.skipped.invalid ?? 0) + invalid;
  result.warnings = [...warnings, ...result.warnings];
  return result;
}
