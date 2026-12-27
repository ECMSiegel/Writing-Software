import { moreThanYear, importCslItems, taggedName, unreadFields, unsureNames, type CslImportResult, type Unread } from "./cslImport";
import { normalizeDoi } from "./identifiers";
import type { Source } from "./types";

export const RIS_MAX_CHARS = 5 * 1024 * 1024;
export const RIS_MAX_ENTRIES = 5000;

const TYPE: Record<string, string> = {
  JOUR: "article-journal", EDBOOK: "book", JFULL: "article-journal", BOOK: "book", CHAP: "chapter",
  THES: "thesis", RPRT: "report", CONF: "paper-conference", CPAPER: "paper-conference",
  NEWS: "article-newspaper", MAG: "article-magazine", ELEC: "webpage", WEB: "webpage",
  GEN: "article", UNPB: "article", ADVS: "motion_picture", SOUND: "song", VIDEO: "motion_picture",
};
/** Tags whose value is a title. */
const TITLES = ["TI", "T1", "T2", "BT", "JO", "JF", "JA"];
/** Where a line without a tag that carries on a title is noted; no RIS tag is spelled so. */
const CARRIED_ON = "carried on";
const clean = (value: string | undefined) => value?.replace(/\s+/g, " ").trim() || undefined;

/** Read plain RIS tagged records; no scripts, entities, or external lookups are evaluated. */
export function parseRis(text: string, existing: Source[] = []): CslImportResult {
  if (text.length > RIS_MAX_CHARS) throw new Error("This RIS file is larger than 5 MB. Split it into smaller files.");
  const records: Map<string, string[]>[] = [];
  const warnings: string[] = [];
  let current: Map<string, string[]> | null = null;
  let sawTag = false;
  let lastKey = "";
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  for (const [index, line] of lines.entries()) {
    const tag = line.match(/^([A-Z0-9]{2})\s+-\s?(.*)$/);
    if (!tag) {
      if (line.trim() && TITLES.includes(lastKey)) current?.set(CARRIED_ON, [line]);
      continue;
    }
    sawTag = true;
    const [, key, raw] = tag;
    lastKey = key;
    const value = raw.trim();
    if (key === "TY") {
      if (current) warnings.push(`RIS record ${records.length + 1} was missing ER and was closed at the next TY line.`);
      if (records.length >= RIS_MAX_ENTRIES) throw new Error(`This RIS file has more than ${RIS_MAX_ENTRIES} records. Split it into smaller files.`);
      current = new Map([["TY", [value]]]);
      records.push(current);
    } else if (current) {
      if (key === "ER") current = null;
      else {
        const values = current.get(key) ?? [];
        values.push(value);
        current.set(key, values);
      }
    } else if (key !== "ER") {
      warnings.push(`Ignored RIS data on line ${index + 1} outside a TY/ER record.`);
    }
  }
  if (!sawTag || records.length === 0) throw new Error("This file does not contain any RIS records.");
  if (current) warnings.push(`RIS record ${records.length} ended without an ER line.`);

  let invalid = 0;
  const unsure = new Set<string>();
  const unread = new Set<Unread>();
  const name = (value: string) => taggedName(value, unsure);
  const items = records.flatMap((record, index) => {
    const get = (...keys: string[]) => keys.flatMap((key) => record.get(key) ?? []).map(clean).filter((v): v is string => !!v);
    const title = get("TI", "T1")[0];
    if (!title) {
      invalid++;
      warnings.push(`RIS record ${index + 1} was skipped because it had no title.`);
      return [];
    }
    const type = TYPE[get("TY")[0]?.toUpperCase() ?? ""] ?? "article";
    const edited = get("TY")[0]?.toUpperCase() === "EDBOOK";
    const authors = edited ? [] : get("AU", "A1").map(name);
    const editors = [...(edited ? get("AU", "A1") : []), ...get("A2", "ED")].map(name);
    const isBook = ["BOOK", "CHAP", "EDBOOK"].includes(get("TY")[0]?.toUpperCase() ?? "");
    const year = get("PY", "Y1")[0]?.match(/\b\d{4}\b/)?.[0];
    const doiText = get("DO", "M3")[0];
    const doi = doiText ? normalizeDoi(doiText.replace(/[.,;]+$/, "")) : null;
    const start = get("SP")[0];
    const end = get("EP")[0];
    const pages = start && end ? `${start}-${end}` : start;
    const tyCode = get("TY")[0]?.toUpperCase() ?? "";
    // C7 (article number) and M1 (report number) are guesses, unverified against a real export.
    const number = tyCode === "JOUR" ? get("C7")[0] : tyCode === "RPRT" ? get("M1")[0] : undefined;
    // M3 of a thesis says which kind it is, unless it holds the DOI. Its university is PB.
    const genre = tyCode === "THES" ? get("M3").find((value) => !normalizeDoi(value.replace(/[.,;]+$/, ""))) : undefined;
    if (get("ET")[0] && type !== "article-journal") unread.add("edition"); // of an article: the day it stood online
    if (get("A3", "A4")[0]) unread.add("translator or series editor");
    if (moreThanYear(get("PY", "Y1", "DA"))) unread.add("full date");
    if (/\d/.test(get("Y2").join())) unread.add("date of access");
    if (get(CARRIED_ON)[0]) unread.add("the second line of a title");
    const item: Record<string, unknown> = {
      type,
      title,
      ...(get("ID")[0] ? { id: get("ID")[0] } : {}),
      ...(authors.length ? { author: authors } : {}),
      ...(get("T2", "JO", "JF", "JA", "BT")[0] ? { "container-title": get("T2", "JO", "JF", "JA", "BT")[0] } : {}),
      ...(editors.length ? { editor: editors } : {}),
      ...(get("PB")[0] ? { publisher: get("PB")[0] } : {}),
      ...(get("CY")[0] ? { "publisher-place": get("CY")[0] } : {}),
      ...(number ? { number } : {}),
      ...(genre ? { genre } : {}),
      ...(get("VL")[0] ? { volume: get("VL")[0] } : {}),
      ...(get("IS")[0] ? { issue: get("IS")[0] } : {}),
      ...(pages ? { page: pages.replace(/\s*[-–]+\s*/, "–").replace(/\s*[-–]{2,}\s*/g, "–") } : {}),
      ...(year ? { issued: { "date-parts": [[Number(year)]] } } : {}),
      ...(doi ? { DOI: doi } : {}),
      ...(isBook && get("SN")[0] ? { ISBN: get("SN")[0] } : {}), // a journal's SN is an ISSN, which Source has no field for: dropped
      ...(get("UR")[0] ? { URL: get("UR")[0] } : {}),
      ...(get("AB")[0] ? { abstract: get("AB")[0] } : {}),
    };
    return [item];
  });
  return importCslItems(items, existing, "Imported from RIS", invalid, [...warnings, ...unsureNames(unsure), ...unreadFields(unread)]);
}
