import { moreThanYear, importCslItems, taggedName, unreadFields, unsureNames, type CslImportResult, type Unread } from "./cslImport";
import { TYPE, ENDNOTE_MAX_CHARS, ENDNOTE_MAX_ENTRIES, SECONDARY_NOT_EDITOR, clean } from "./endnoteImport";
import { normalizeDoi } from "./identifiers";
import type { Source } from "./types";

/** Where a line without a tag that carries on a title is noted; no EndNote tag is spelled so. */
const CARRIED_ON = "carried on";

/** Read EndNote's %-tagged text (".enw"): "%0 Journal Article", "%A Name", "%T Title", records split by blank lines. */
export function parseEnw(text: string, existing: Source[] = []): CslImportResult {
  if (text.length > ENDNOTE_MAX_CHARS) throw new Error("This EndNote file is larger than 5 MB. Split it into smaller files.");
  const records: Map<string, string[]>[] = [];
  let current: Map<string, string[]> | null = null;
  let lastKey = "";
  for (const line of text.replace(/^﻿/, "").split(/\r?\n/)) {
    if (!line.trim()) { current = null; continue; }
    const tag = line.match(/^%(\S)\s+(.*)$/);
    if (!tag) {
      // A tag alone on its line ("%J") is an empty field, not more of the title.
      if (["T", "B", "J"].includes(lastKey) && !/^%\S$/.test(line)) current?.set(CARRIED_ON, [line]);
      continue;
    }
    const [, key, raw] = tag;
    lastKey = key;
    if (key === "0") {
      if (records.length >= ENDNOTE_MAX_ENTRIES) throw new Error(`This EndNote file has more than ${ENDNOTE_MAX_ENTRIES} records. Split it into smaller files.`);
      current = new Map();
      records.push(current);
    }
    if (!current) continue; // data before any %0 line belongs to no record
    const list = current.get(key);
    if (list) list.push(raw); else current.set(key, [raw]);
  }
  if (!records.length) throw new Error("This file does not contain any EndNote records (each starts with a %0 line).");

  const warnings: string[] = [];
  let invalid = 0;
  const unsure = new Set<string>();
  const unread = new Set<Unread>();
  const creator = (value: string) => taggedName(value, unsure);
  const items = records.flatMap((record, index) => {
    const get = (key: string) => (record.get(key) ?? []).map((v) => clean(v)).filter((v): v is string => !!v);
    const title = get("T")[0];
    if (!title) {
      invalid++;
      warnings.push(`EndNote record ${index + 1} was skipped because it had no title.`);
      return [];
    }
    const typeKey = (get("0")[0] ?? "").toLowerCase();
    const type = TYPE[typeKey] ?? "article";
    // As the XML reader: of an edited book %A are the editors, and %E (EndNote's Secondary Author) is the editor of
    // most types; of a book it is the series editor. Without any %A it is kept: other programs write an editor so.
    const edited = typeKey === "edited book";
    const secondary = !SECONDARY_NOT_EDITOR.has(typeKey) || !get("A").length;
    const authors = (edited ? [] : get("A")).map(creator);
    const editors = [...(edited ? get("A") : []), ...(secondary ? get("E") : [])].map(creator);
    const year = get("D")[0]?.match(/\b\d{4}\b/)?.[0];
    const doi = get("R")[0] ? normalizeDoi(get("R")[0].replace(/[.,;]+$/, "")) : null;
    const container = get("J")[0] ?? get("B")[0];
    const pages = get("P")[0];
    if (get("7")[0] && type !== "article-journal") unread.add("edition"); // of an article: the day it stood online
    if (get("?")[0] || get("H")[0] || get("Y")[0] || (get("E")[0] && !secondary)) unread.add("translator or series editor");
    if (moreThanYear([...get("D"), ...get("8")])) unread.add("full date");
    if (get("[")[0]) unread.add("date of access");
    if (get(CARRIED_ON)[0]) unread.add("the second line of a title");
    return [{
      type,
      title,
      ...(authors.length ? { author: authors } : {}),
      ...(editors.length ? { editor: editors } : {}),
      ...(container ? { "container-title": container } : {}),
      ...(get("I")[0] ? { publisher: get("I")[0] } : {}),
      ...(type === "thesis" && get("9")[0] ? { genre: get("9")[0] } : {}),
      ...(get("C")[0] ? { "publisher-place": get("C")[0] } : {}),
      ...(get("V")[0] ? { volume: get("V")[0] } : {}),
      ...(get("N")[0] ? { issue: get("N")[0] } : {}),
      ...(pages ? { page: pages.replace(/\s*[-–]+\s*/, "–").replace(/\s*[-–]{2,}\s*/g, "–") } : {}),
      ...(year ? { issued: { "date-parts": [[Number(year)]] } } : {}),
      ...(doi ? { DOI: doi } : {}),
      ...(get("@")[0] ? { ISBN: get("@")[0] } : {}),
      ...(get("U")[0] ? { URL: get("U")[0] } : {}),
      ...(get("X")[0] ? { abstract: get("X")[0] } : {}),
    }];
  });
  return importCslItems(items, existing, "Imported from EndNote", invalid, [...warnings, ...unsureNames(unsure), ...unreadFields(unread)]);
}
