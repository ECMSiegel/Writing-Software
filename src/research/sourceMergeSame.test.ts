import { afterEach, describe, expect, it, vi } from "vitest";
import { doiKey, isbnKey } from "./identifiers";
import type { SourceDraft } from "./lookup";
import { reviewSourceImport, type ExactDuplicateRow, type ExactMatchMethod, type PossibleMatchRow, type SourceImportReview, type SourceReviewRow } from "./sourceMerge";
import type { Source } from "./types";

// The review compares only records that share a key. `everyPair` is the review as it was in 0.8.0, every
// imported record against every one already there, kept here only to show that both give the same rows and warnings.
function everyPair(candidates: SourceDraft[], existing: Source[]): SourceImportReview {
  const newSources: SourceReviewRow[] = [];
  const exactDuplicates: ExactDuplicateRow[] = [];
  const possibleMatches: PossibleMatchRow[] = [];
  const warnings: string[] = [];

  candidates.forEach((candidate, candidateIndex) => {
    const exactIds = new Set<string>();
    const methods = new Set<ExactMatchMethod>();
    const suggestions: PossibleMatchRow["matches"] = [];

    for (const source of existing) {
      const candidateDoi = candidate.doi ? doiKey(candidate.doi) : null;
      const existingDoi = source.doi ? doiKey(source.doi) : null;
      const conflictingDoi = Boolean(candidateDoi && existingDoi && candidateDoi !== existingDoi);
      const sameDoi = Boolean(candidateDoi && existingDoi && candidateDoi === existingDoi);
      const candidateIsbn = candidate.isbn ? isbnKey(candidate.isbn) : null;
      const existingIsbn = source.isbn ? isbnKey(source.isbn) : null;
      const sameIsbn = Boolean(candidateIsbn && existingIsbn && candidateIsbn === existingIsbn);
      const sameVerifiedExternal = Boolean(
        verifiedExternalId(candidate.cslId) &&
        verifiedExternalId(candidate.cslId) === verifiedExternalId(source.cslId),
      );
      const sameUnverifiedId = Boolean(
        candidate.cslId?.trim() &&
        source.cslId?.trim() &&
        normalizeText(candidate.cslId) === normalizeText(source.cslId) &&
        !verifiedExternalId(candidate.cslId),
      );

      const sameTitle = Boolean(normalizeText(candidate.title) && normalizeText(candidate.title) === normalizeText(source.title));
      // A part of a book shares the book's ISBN with the other parts, and from a BibTeX crossref its DOI too: such a
      // number counts only with the same title and authors. One DOI on two plainly different parts is the book's as well.
      const samePart = sameTitle && normalizeText(candidate.authors.join("|")) === normalizeText(source.authors.join("|"));
      const doiNamesIt = sameDoi && (samePart || !(borrowsDoi(candidate) || borrowsDoi(source) || (!sameTitle && otherPart(candidate, source))));
      if (doiNamesIt) methods.add("doi");
      if (!conflictingDoi && sameVerifiedExternal) methods.add("external-id");
      const candidateEdition = normalizeText(candidate.edition ?? "");
      const existingEdition = normalizeText(source.edition ?? "");
      const sameIsbnEditionType = Boolean(
        !conflictingDoi && sameIsbn && candidate.kind === source.kind && (candidate.kind === "book" || samePart) &&
        candidateEdition && existingEdition && candidateEdition === existingEdition,
      );
      if (sameIsbnEditionType) methods.add("isbn-edition-type");

      const reasons: string[] = [];
      const sameCreators = Boolean(creatorKey(candidate) && creatorKey(candidate) === creatorKey(source));
      const sameYear = Boolean(yearKey(candidate) && yearKey(candidate) === yearKey(source));
      const sameKind = candidate.kind === source.kind;

      if (sameTitle) reasons.push("title");
      if (sameCreators) reasons.push("creators");
      if (sameYear) reasons.push("year");
      if (sameKind) reasons.push("kind");
      if (sameIsbn) reasons.push("isbn");
      if (sameDoi) reasons.push("doi");
      if (sameVerifiedExternal) reasons.push("external-id");
      if (sameUnverifiedId) reasons.push("unverified-csl-id");
      if (conflictingDoi && (sameTitle || sameIsbn || sameVerifiedExternal || sameUnverifiedId || (sameCreators && sameYear && sameKind))) {
        reasons.push("conflicting-doi");
        warnings.push(`The imported source “${candidate.title}” has a DOI that differs from “${source.title}”. Review both records before choosing.`);
      }

      const isExact = doiNamesIt || (!conflictingDoi && (sameVerifiedExternal || sameIsbnEditionType));
      if (isExact) exactIds.add(source.id);
      else if (sameTitle || (sameCreators && sameYear && sameKind) || sameIsbn || sameDoi || sameVerifiedExternal || sameUnverifiedId) {
        suggestions.push({ existingSourceId: source.id, reasons });
      }
    }

    if (exactIds.size) {
      exactDuplicates.push({
        candidateIndex,
        candidate,
        existingSourceIds: [...exactIds],
        matchedBy: (["doi", "external-id", "isbn-edition-type"] as const).filter((method) => methods.has(method)),
      });
    } else if (suggestions.length) {
      possibleMatches.push({ candidateIndex, candidate, matches: suggestions });
    } else {
      newSources.push({ candidateIndex, candidate });
    }
  });

  return { newSources, exactDuplicates, possibleMatches, warnings: [...new Set(warnings)] };
}

const borrowsDoi = (source: SourceDraft | Source) =>
  Boolean((source.cslData?.bibtex as { fields?: { crossref?: string } } | undefined)?.fields?.crossref);

const isPart = (source: SourceDraft | Source) => source.kind === "chapter" || source.kind === "conference";
const firstPage = (source: SourceDraft | Source) => /\d+/.exec(source.pages ?? "")?.[0];

/** A book and a part of one, or two parts whose pages begin at different numbers. */
function otherPart(a: SourceDraft | Source, b: SourceDraft | Source): boolean {
  if ((a.kind === "book" && isPart(b)) || (b.kind === "book" && isPart(a))) return true;
  if (!isPart(a) || !isPart(b)) return false;
  const [one, other] = [firstPage(a), firstPage(b)];
  return Boolean(one && other && one !== other);
}
const normalizeText = (value: string): string => value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

function verifiedExternalId(value: string | undefined): string | null {
  if (!value) return null;
  if (!/^https?:\/\/(?:www\.)?zotero\.org\/users\/\d+\/items\/[^/?#]+\/?$/i.test(value)) return null;
  try {
    const url = new URL(value);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password || url.port || url.search || url.hash) return null;
    if (url.hostname.toLowerCase() !== "zotero.org" && url.hostname.toLowerCase() !== "www.zotero.org") return null;
    const match = /^\/users\/(\d+)\/items\/([^/]+)\/?$/.exec(url.pathname);
    return match ? `zotero:${match[1]}:${match[2]}` : null;
  } catch {
    return null;
  }
}

function creatorKey(source: Pick<SourceDraft, "creators" | "authors">): string {
  const creators = (source.creators ?? []).flatMap((creator) => {
    const fields = [creator.role, creator.given, creator.family, creator.literal].map((field) => normalizeText(field ?? ""));
    return fields.slice(1).some(Boolean) ? [fields.join("\u001f")] : [];
  });
  const values = creators.length
    ? creators
    : source.authors.map((author) => `author\u001f${normalizeText(author)}`).filter((author) => author !== "author\u001f");
  return values.join("\u001e");
}

const yearKey = (source: Pick<SourceDraft, "year" | "publishedDate">): string =>
  /^(\d{4})/.exec(source.year?.trim() || source.publishedDate?.trim() || "")?.[1] ?? "";

/** The same numbers every time (mulberry32). */
function dice(seed: number) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { chance: (p: number) => next() < p, upTo: (n: number) => Math.floor(next() * n), one: <T,>(of: readonly T[]) => of[Math.floor(next() * of.length)] };
}

const TITLES = [
  "", "   ", "Rivers and Mills", " rivers  and mills ", "RIVERS AND MILLS", "Ｒivers and Mills", "Rivers\u00a0and Mills", "Rivers and Mills, 2nd ed.",
  "河流与磨坊", "河流與磨坊", "川と水車", "Реки и мельницы", "реки и мельницы", "الأنهار والمطاحن", "Cafe\u0301", "Café", "İstanbul", "istanbul", "Straße", "strasse", "ﬁnal", "final", "Untitled",
];
const IDS = [
  "http://zotero.org/users/1/items/AAAA", "https://www.zotero.org/users/1/items/AAAA/", "http://zotero.org/users/1/items/aaaa", "http://zotero.org/users/2/items/AAAA",
  "http://zotero.org/users/1/items/BBBB", "http://zotero.org/users/1/items/BBBB?x=1", "http://zotero.org:80/users/1/items/BBBB", "http://zotero.org/groups/9/items/AAAA", "smith2020", "Smith2020", " smith2020 ", "ＳＭＩＴＨ2020", "  ", "",
];
const DOIS = ["10.1234/a", "https://doi.org/10.1234/A", "doi: 10.1234/a", "10.1234/b", "10.1234/B ", "10.1234/c", "10.99/short", "not a doi", ""];
const ISBNS = ["9780306406157", "978-0-306-40615-7", "0-306-40615-2", "0306406152", "9783161484100", "080442957X", "080442957x", "9780306406158", "bad", ""];
const NAMES = ["Ada Lovelace", " ada  lovelace", "Lovelace", "山田 太郎", "Élodie", "E\u0301lodie", "", "  "];

function messy(d: ReturnType<typeof dice>): SourceDraft {
  const maybe = <K extends keyof SourceDraft>(key: K, p: number, value: () => SourceDraft[K]) => (d.chance(p) ? { [key]: value() } : {});
  return {
    kind: d.one(["book", "journal", "chapter"]),
    title: d.chance(0.35) ? `Alone ${d.upTo(500)}` : d.one(TITLES),
    authors: Array.from({ length: d.upTo(3) }, () => d.one(NAMES)),
    ...maybe("creators", 0.5, () => Array.from({ length: d.upTo(3) }, () => ({ role: d.one(["author", "Author", "editor"]), ...(d.chance(0.6) ? { given: d.one(NAMES) } : {}), ...(d.chance(0.6) ? { family: d.one(NAMES) } : {}), ...(d.chance(0.2) ? { literal: d.one(NAMES) } : {}) }))),
    ...maybe("year", 0.6, () => d.one(["2019", "2020", " 2020 ", "2020a", "c. 2020", "n.d.", "", "  "])),
    ...maybe("publishedDate", 0.4, () => d.one(["2020-05-01", "2019", "May 2020", ""])),
    ...maybe("doi", 0.5, () => d.one(DOIS)),
    ...maybe("isbn", 0.3, () => d.one(ISBNS)),
    ...maybe("edition", 0.4, () => d.one(["1st", " 1ST ", "2nd", "", " "])),
    ...maybe("cslId", 0.3, () => d.one(IDS)),
    ...maybe("pages", 0.4, () => d.one(["1-20", "21-40", "xii"])),
    ...maybe("cslData", 0.1, () => ({ bibtex: { fields: { crossref: "whole" } } })),
    ...(d.chance(0.1) ? { doi: undefined, year: undefined, creators: undefined } : {}),
  };
}
/** Sources of a project; now and then two of them carry the same id. */
const library = (d: ReturnType<typeof dice>, size: number): Source[] =>
  Array.from({ length: size }, (_, i) => ({ id: `s${d.chance(0.1) ? d.upTo(size) : i}`, ...messy(d) }));

describe("reviewSourceImport against the review of every pair", () => {
  it("gives the same rows, in the same order, with the same warnings, for 400 messy libraries", () => {
    const seen = { fresh: 0, warnings: 0, matchedBy: new Set<string>(), reasons: new Set<string>(), sameId: 0 };
    for (let seed = 1; seed <= 400; seed++) {
      const d = dice(seed);
      const size = seed % 200 === 0 ? 120 : 30;
      const existing = library(d, d.upTo(size));
      const candidates = Array.from({ length: d.upTo(size) }, () => messy(d));
      const got = reviewSourceImport(candidates, existing);
      expect(got, `library ${seed}`).toEqual(everyPair(candidates, existing));
      for (const row of [...got.newSources, ...got.exactDuplicates, ...got.possibleMatches]) expect(row.candidate).toBe(candidates[row.candidateIndex]);
      seen.fresh += got.newSources.length;
      seen.warnings += got.warnings.length;
      seen.sameId += existing.length - new Set(existing.map((source) => source.id)).size;
      got.exactDuplicates.forEach((row) => row.matchedBy.forEach((method) => seen.matchedBy.add(method)));
      got.possibleMatches.forEach((row) => row.matches.forEach((match) => match.reasons.forEach((reason) => seen.reasons.add(reason))));
    }
    // The libraries really held every sort of row.
    expect(seen.fresh).toBeGreaterThan(500);
    expect(seen.warnings).toBeGreaterThan(100);
    expect(seen.sameId).toBeGreaterThan(100);
    expect([...seen.matchedBy].sort()).toEqual(["doi", "external-id", "isbn-edition-type"]);
    expect([...seen.reasons].sort()).toEqual(["conflicting-doi", "creators", "doi", "external-id", "isbn", "kind", "title", "unverified-csl-id", "year"]);
  });

  it("refuses a damaged record in the same cases, and only looks at one when there is something to compare with", () => {
    const answer = (review: typeof everyPair, candidates: SourceDraft[], existing: Source[]) => {
      try { return review(candidates, existing); } catch (error) { return (error as Error).name; }
    };
    const whole = messy(dice(1));
    const damaged = [{ title: undefined }, { authors: undefined, creators: undefined }, { year: 2020 }, { doi: 5 }, { cslId: 5 }, { edition: null }, { isbn: 5 }, { creators: null }]
      .map((fields) => ({ ...whole, ...fields }) as unknown as SourceDraft);
    for (const record of damaged) for (const existing of [[], library(dice(2), 3)])
      expect(answer(reviewSourceImport, [whole, record], existing)).toEqual(answer(everyPair, [whole, record], existing));
    expect(reviewSourceImport(damaged, []).newSources).toHaveLength(damaged.length);
  });
});

describe("the work reviewSourceImport does", () => {
  afterEach(() => vi.restoreAllMocks());

  it("grows with the number of records, not with the number of pairs", () => {
    const record = (i: number): SourceDraft => ({ kind: "book", title: `Study ${i}`, authors: [`Writer ${i}`, "Ada Lovelace"], year: "2020", edition: "1st", cslId: `key${i}`, doi: `10.1234/${i}` });
    const existing = Array.from({ length: 300 }, (_, i) => ({ id: `s${i}`, ...record(i * 2) }));
    const candidates = Array.from({ length: 300 }, (_, i) => record(i));
    const cleaned = vi.spyOn(String.prototype, "normalize");
    const { exactDuplicates } = reviewSourceImport(candidates, existing);
    expect(exactDuplicates).toHaveLength(150);
    expect(cleaned.mock.calls.length).toBeLessThanOrEqual(600 * 5 + 150 * 2); // title, edition, id and two authors of each record, once; the authors of a pair with one DOI
  });
});
