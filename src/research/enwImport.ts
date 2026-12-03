import { parseCslJson, type CslImportResult } from "./cslImport";
import { TYPE, creator, ENDNOTE_MAX_CHARS, ENDNOTE_MAX_ENTRIES } from "./endnoteImport";
import { normalizeDoi } from "./identifiers";
import type { Source } from "./types";

const clean = (value: string | undefined) => value?.replace(/\s+/g, " ").trim() || undefined;

/** Read EndNote's %-tagged text (".enw"): "%0 Journal Article", "%A Name", "%T Title", records split by blank lines. */
export function parseEnw(text: string, existing: Source[] = []): CslImportResult {
  if (text.length > ENDNOTE_MAX_CHARS) throw new Error("This EndNote file is larger than 5 MB. Split it into smaller files.");
  const records: Map<string, string[]>[] = [];
  let current: Map<string, string[]> | null = null;
  for (const line of text.replace(/^﻿/, "").split(/\r?\n/)) {
    if (!line.trim()) { current = null; continue; }
    const tag = line.match(/^%(\S)\s+(.*)$/);
    if (!tag) continue;
    const [, key, raw] = tag;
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
  const items = records.flatMap((record, index) => {
    const get = (key: string) => (record.get(key) ?? []).map((v) => clean(v)).filter((v): v is string => !!v);
    const title = get("T")[0];
    if (!title) {
      invalid++;
      warnings.push(`EndNote record ${index + 1} was skipped because it had no title.`);
      return [];
    }
    const typeKey = (get("0")[0] ?? "").toLowerCase();
    const authors = get("A").map(creator);
    const editors = get("E").map(creator);
    const year = get("D")[0]?.match(/\b\d{4}\b/)?.[0];
    const doi = get("R")[0] ? normalizeDoi(get("R")[0].replace(/[.,;]+$/, "")) : null;
    const container = get("J")[0] ?? get("B")[0];
    const pages = get("P")[0];
    return [{
      type: TYPE[typeKey] ?? "article",
      title,
      ...(authors.length ? { author: authors } : {}),
      ...(editors.length ? { editor: editors } : {}),
      ...(container ? { "container-title": container } : {}),
      ...(get("I")[0] ? { publisher: get("I")[0] } : {}),
      ...(get("C")[0] ? { "publisher-place": get("C")[0] } : {}),
      ...(get("V")[0] ? { volume: get("V")[0] } : {}),
      ...(get("N")[0] ? { issue: get("N")[0] } : {}),
      ...(pages ? { page: pages.replace(/\s*[-–]\s*/, "–") } : {}),
      ...(year ? { issued: { "date-parts": [[Number(year)]] } } : {}),
      ...(doi ? { DOI: doi } : {}),
      ...(get("@")[0] ? { ISBN: get("@")[0] } : {}),
      ...(get("U")[0] ? { URL: get("U")[0] } : {}),
      ...(get("X")[0] ? { abstract: get("X")[0] } : {}),
    }];
  });
  const result = parseCslJson(JSON.stringify(items), existing);
  for (const source of result.sources) source.lookupNote = "Imported from EndNote";
  if (invalid) result.skipped.invalid = (result.skipped.invalid ?? 0) + invalid;
  result.warnings = [...warnings, ...result.warnings];
  return result;
}
