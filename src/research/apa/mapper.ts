import type { Source, SourceCreator } from "../types";
import type { CslDate, CslItem, CslName } from "./types";

const SUFFIX = /^(.*?),?\s+(Jr\.?|Sr\.?|II|III|IV)$/;

/** A legacy `authors[]` line: the last word is the family name; a trailing Jr., Sr., II, III or IV becomes the suffix. */
function nameFromString(line: string): CslName {
  let text = line.trim();
  let suffix: string | undefined;
  const m = SUFFIX.exec(text);
  if (m) {
    text = m[1];
    suffix = m[2].endsWith(".") || m[2].startsWith("I") ? m[2] : `${m[2]}.`;
  }
  const words = text.split(/\s+/);
  const out: CslName = { family: words.pop() };
  if (words.length) out.given = words.join(" ");
  if (suffix) { out.suffix = suffix; out["comma-suffix"] = true; }
  return out;
}

function nameFromCreator(c: SourceCreator): CslName {
  if (c.organization || (c.literal && !c.family)) return { literal: c.literal ?? c.family ?? "" };
  const out: CslName = {};
  if (c.family) out.family = c.family;
  if (c.given) out.given = c.given;
  if (c.suffix) { out.suffix = c.suffix; out["comma-suffix"] = true; }
  return out;
}

/** "2019", "2019-05" and "2019-05-03" become date parts; any other text stays as typed; empty gives none. */
function dateOf(text: string | undefined): CslDate | undefined {
  const t = text?.trim();
  if (!t) return undefined;
  const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(t);
  if (!m) return { literal: t };
  return { "date-parts": [[+m[1], ...(m[2] ? [+m[2]] : []), ...(m[3] ? [+m[3]] : [])]] };
}

function doiOf(doi: string): string {
  return doi.replace(/^\s*(doi:\s*|https?:\/\/(dx\.)?doi\.org\/)/i, "").trim();
}

/** "2nd ed." gives "2". Text with no leading digits stays as typed. */
function editionOf(edition: string): string {
  const m = /^\s*(\d+)/.exec(edition);
  return m ? m[1] : edition.trim();
}

function typeOf(s: Source): string {
  switch (s.kind) {
    case "book": return "book";
    case "journal": return "article-journal";
    case "website": return "webpage";
    case "chapter": return "chapter";
    case "thesis": return "thesis";
    case "report": return "report";
    case "conference": return "paper-conference";
    case "newspaper": return s.periodicalKind === "magazine" ? "article-magazine" : "article-newspaper";
    case "interview": return s.unpublished ? "personal_communication" : "interview";
    case "media": return /podcast/i.test(s.medium ?? "") ? "broadcast" : "motion_picture";
    default: return "document";
  }
}

const NAME_ROLES = ["editor", "translator", "interviewer", "director", "host", "producer", "composer"] as const;

/** One source as the engine reads it. Creates every field only when it has a value. */
export function sourceToCsl(s: Source): CslItem {
  const c: CslItem = { id: s.id, type: typeOf(s), title: s.title };
  if (s.shortTitle) c["title-short"] = s.shortTitle;

  const creators = s.creators ?? [];
  const named = (role: string) => creators.filter((k) => k.role === role).map(nameFromCreator);
  const authors = named("author");
  if (authors.length) c.author = authors;
  else if (s.authors?.some((a) => a.trim())) c.author = s.authors.filter((a) => a.trim()).map(nameFromString);
  for (const role of NAME_ROLES) {
    const list = named(role);
    if (list.length) c[role] = list;
  }

  const group = c.author?.length === 1 ? c.author[0].literal?.trim() : undefined;
  const container = (s.journal || s.container || s.website)?.trim();
  if (container && container !== group) c["container-title"] = container;
  const publisher = (s.publisher || s.institution)?.trim();
  if (publisher && publisher !== group) c.publisher = publisher;

  if (s.edition) c.edition = editionOf(s.edition);
  if (s.event) c["event-title"] = s.event;
  if (s.eventPlace) c["event-place"] = s.eventPlace;
  const eventDate = dateOf(s.eventDate);
  if (eventDate) c["event-date"] = eventDate;

  const issued = dateOf(s.publishedDate || s.year);
  if (issued) c.issued = issued;
  const original = dateOf(s.originalDate);
  if (original) c["original-date"] = original;
  if (s.changesOverTime) {
    const accessed = dateOf(s.accessed);
    if (accessed) c.accessed = accessed;
  }

  if (s.volume) c.volume = s.volume;
  if (s.issue) c.issue = s.issue;
  if (s.pages) c.page = s.pages.replace(/\s*-\s*/g, "–");
  const number = s.articleNumber || s.reportNumber || s.episode;
  if (number) c.number = number.replace(/-/g, "\\-");
  if (s.season) c["collection-number"] = s.season;
  if (s.doi) c.DOI = doiOf(s.doi);
  if (s.url) c.URL = s.url;
  if (s.isbn) c.ISBN = s.isbn;

  if (s.genre) c.genre = s.genre;
  if (s.medium) c.medium = s.medium;
  if (s.archive) c.archive = s.archive;
  if (s.archiveLocation) c.archive_location = s.archiveLocation;
  if (s.section) c.section = s.section;
  if (s.status) c.status = s.status;
  return c;
}

/**
 * A footnote's locator text as the engine's locator and label. `label` is `Footnote.locatorLabel` when the writer chose one
 * ("page", "paragraph", "chapter", "timestamp"); without it the text decides. An empty locator gives an empty label.
 */
export function locatorToCsl(locator: string, label?: string): { locator: string; label: string } {
  const text = locator.trim();
  if (!text) return { locator: "", label: "" };
  const fixed = label === "timestamp" ? "none" : label && label !== "page" ? label : undefined;
  const stamp = /^\d+:\d{2}(?::\d{2})?(?:\s*[-–]\s*\d+:\d{2}(?::\d{2})?)?$/.test(text);
  if (stamp) return { locator: text, label: "none" };
  let m = /^(?:pp?\.?\s*)?(\d+[a-z]?(?:\s*[-–]\s*\d+[a-z]?)?)$/i.exec(text);
  if (m) return { locator: m[1].replace(/\s*-\s*/, "–"), label: fixed ?? "page" };
  m = /^para(?:graph)?s?\.?\s*(.+)$/i.exec(text);
  if (m) return { locator: m[1], label: "paragraph" };
  m = /^(?:chapter|ch\.?)\s*(.+)$/i.exec(text);
  if (m) return { locator: m[1], label: "chapter" };
  return { locator: text, label: fixed ?? "page" };
}
