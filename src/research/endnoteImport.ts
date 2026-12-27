import { moreThanYear, importCslItems, taggedName, unreadFields, unsureNames, type CslImportResult, type Unread } from "./cslImport";
import { normalizeDoi } from "./identifiers";
import type { Source } from "./types";
import { scanXml, xmlAttribute, xmlUnescape } from "./xmlScan";

export const ENDNOTE_MAX_CHARS = 5 * 1024 * 1024;
export const ENDNOTE_MAX_ENTRIES = 5000;

export const TYPE: Record<string, string> = {
  "journal article": "article-journal", "electronic article": "article-journal", "book": "book",
  "edited book": "book", "book section": "chapter", "book chapter": "chapter",
  "thesis": "thesis", "report": "report", "conference paper": "paper-conference",
  "conference proceedings": "paper-conference", "newspaper article": "article-newspaper",
  "magazine article": "article-magazine", "web page": "webpage", "online database": "webpage",
  "film or broadcast": "motion_picture", "music": "song",
};
export const clean = (value: string | undefined) => value?.replace(/\s+/g, " ").trim() || undefined;
const FIELDS = new Set(["title", "secondary-title", "publisher", "pub-location", "volume", "number", "year",
  "electronic-resource-num", "doi", "pages", "rec-number", "isbn", "url", "abstract", "ref-type",
  "work-type", "edition", "date", "access-date", "full-title"]); // the last four only to say they were left out
/**
 * The types whose Secondary Author is somebody else (series editor, director, institution, recipient ...), by the tables
 * of reference types on docs.endnote.com. For every other type, an unknown one too, it is taken as the editor.
 */
export const SECONDARY_NOT_EDITOR = new Set(["book", "edited book", "audiovisual material", "classical work", "computer program",
  "map", "online multimedia", "report", "unpublished work", "web page", "catalog", "chart or table", "dataset", "equation", "figure",
  "film or broadcast", "government document", "interview", "legal rule or regulation", "multimedia application", "pamphlet", "patent",
  "personal communication", "podcast", "social media", "television episode"]);
const CONTEXT = new Set(["authors", "secondary-authors", "tertiary-authors", "subsidiary-authors"]);
type Rec = { fields: Map<string, string[]>; typeName?: string; authors: string[]; editors: string[]; others?: boolean };

/** One forward pass: complete <record> elements with the fields we read. Unknown tags are dropped. */
function readRecords(xml: string): Rec[] {
  const records: Rec[] = [];
  let current: Rec | null = null;
  let open = new Map<string, number>();
  let capture: { tag: string; role: "field" | "author" | "editor"; parts: string[]; typeName?: string } | null = null;
  scanXml(xml, {
    open(name, attributes, selfClosing) {
      if (!current) {
        if (name === "record" && !selfClosing) {
          current = { fields: new Map(), authors: [], editors: [] };
          open = new Map();
        }
        return;
      }
      if (capture || selfClosing) return;
      if (CONTEXT.has(name)) open.set(name, (open.get(name) ?? 0) + 1);
      let role: "field" | "author" | "editor" | null = null;
      if (name === "author" && (open.get("tertiary-authors") || open.get("subsidiary-authors"))) current.others = true;
      if (name === "author") role = open.get("secondary-authors") ? "editor" : open.get("tertiary-authors") ? null : open.get("authors") ? "author" : null;
      else if (FIELDS.has(name)) role = "field";
      if (role) capture = { tag: name, role, parts: [], typeName: name === "ref-type" ? xmlAttribute(attributes, "name") : undefined };
    },
    close(name) {
      if (!current) return;
      if (capture) {
        if (name !== capture.tag && name !== "record") return; // an open field ends at </record>
        const value = clean(capture.parts.join(""));
        if (capture.tag === "ref-type") current.typeName = clean(capture.typeName) ?? value;
        else if (value && capture.role === "field") {
          const list = current.fields.get(capture.tag);
          if (list) list.push(value); else current.fields.set(capture.tag, [value]);
        }
        else if (value && capture.role === "author") current.authors.push(value);
        else if (value) current.editors.push(value);
        capture = null;
      }
      if (name === "record") {
        records.push(current);
        current = null;
        if (records.length > ENDNOTE_MAX_ENTRIES) throw new Error(`This EndNote XML file has more than ${ENDNOTE_MAX_ENTRIES} records. Split it into smaller files.`);
        return;
      }
      const count = CONTEXT.has(name) ? open.get(name) ?? 0 : 0;
      if (count > 0) open.set(name, count - 1);
    },
    text(value, cdata) {
      if (capture) capture.parts.push(cdata ? value : xmlUnescape(value));
    },
  });
  return records;
}

/** Parse the plain EndNote XML interchange shape without evaluating DTDs or entities. */
export function parseEndnoteXml(text: string, existing: Source[] = []): CslImportResult {
  if (text.length > ENDNOTE_MAX_CHARS) throw new Error("This EndNote XML file is larger than 5 MB. Split it into smaller files.");
  const xml = text.replace(/^\uFEFF/, "");
  if (!/<(?:[\w.-]+:)?xml\b/i.test(xml) || !/<record(?:\s|>)/i.test(xml))
    throw new Error("This file is not an EndNote XML export.");
  const records = readRecords(xml);
  if (!records.length) throw new Error("This EndNote XML export contains no complete records.");
  const warnings: string[] = [];
  let invalid = 0;
  const unsure = new Set<string>();
  const unread = new Set<Unread>();
  const creator = (value: string) => taggedName(value, unsure);
  const items = records.flatMap((record, index) => {
    const get = (...tags: string[]) => tags.flatMap((tag) => record.fields.get(tag) ?? []);
    const title = get("title")[0];
    if (!title) {
      invalid++;
      warnings.push(`EndNote record ${index + 1} was skipped because it had no title.`);
      return [];
    }
    const typeKey = (record.typeName ?? "").toLowerCase();
    const type = TYPE[typeKey] ?? "article";
    const edited = typeKey === "edited book";
    const authors = (edited ? [] : record.authors).map(creator);
    // EndNote's Secondary Author is the Editor for most types; for Book and Edited Book it is the "Series Editor", which is not dropped in as an editor.
    const editors = [...(edited ? record.authors : []), ...(SECONDARY_NOT_EDITOR.has(typeKey) ? [] : record.editors)].map(creator);
    const year = get("year")[0]?.match(/\b\d{4}\b/)?.[0];
    const doiText = get("electronic-resource-num", "doi")[0];
    const doi = doiText ? normalizeDoi(doiText.replace(/[.,;]+$/, "")) : null;
    const pages = get("pages")[0];
    if (get("edition")[0] && type !== "article-journal") unread.add("edition"); // of an article: the day it stood online
    if (record.others || (record.editors.length && SECONDARY_NOT_EDITOR.has(typeKey))) unread.add("translator or series editor");
    if (moreThanYear(get("year", "date"))) unread.add("full date");
    if (get("access-date")[0]) unread.add("date of access");
    if (get("full-title")[0] && !get("secondary-title")[0]) unread.add("journal name");
    const item: Record<string, unknown> = {
      type,
      title,
      ...(get("rec-number")[0] ? { id: get("rec-number")[0] } : {}),
      ...(authors.length ? { author: authors } : {}),
      ...(editors.length ? { editor: editors } : {}),
      ...(get("secondary-title")[0] ? { "container-title": get("secondary-title")[0] } : {}),
      ...(get("publisher")[0] ? { publisher: get("publisher")[0] } : {}),
      ...(type === "thesis" && get("work-type")[0] ? { genre: get("work-type")[0] } : {}),
      ...(get("pub-location")[0] ? { "publisher-place": get("pub-location")[0] } : {}),
      ...(get("volume")[0] ? { volume: get("volume")[0] } : {}),
      ...(get("number")[0] ? { issue: get("number")[0] } : {}),
      ...(pages ? { page: pages.replace(/\s*[-–]+\s*/, "–").replace(/\s*[-–]{2,}\s*/g, "–") } : {}),
      ...(year ? { issued: { "date-parts": [[Number(year)]] } } : {}),
      ...(doi ? { DOI: doi } : {}),
      ...(get("isbn")[0] ? { ISBN: get("isbn")[0] } : {}),
      ...(get("url")[0] ? { URL: get("url")[0] } : {}),
      ...(get("abstract")[0] ? { abstract: get("abstract")[0] } : {}),
    };
    return [item];
  });
  return importCslItems(items, existing, "Imported from EndNote", invalid, [...warnings, ...unsureNames(unsure), ...unreadFields(unread)]);
}
