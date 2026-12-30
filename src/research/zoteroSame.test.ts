import { describe, expect, it } from "vitest";
import { parseCslJson } from "./cslImport";
import type { Source } from "./types";
import { computeZotero3WayDiff, previewZoteroChanges, snapshotSourceFields, type ZoteroExactDuplicateRow, type ZoteroImportResult, type ZoteroOrigin } from "./zotero";

// `everyPair` is the preview of a Zotero refresh as it was until 25 Dec 2026, every item against every source, kept
// here only to show that looking the keys up gives the same rows, order and field differences.
function everyPair(currentSources: Source[], receivedItems: Record<string, unknown>[], lastSyncVersion?: number): ZoteroImportResult {
  const result = parseCslJson(JSON.stringify(receivedItems), currentSources);
  Object.assign(result, { format: "zotero" });
  result.sources.forEach((candidate) => {
    const raw = (candidate.cslData ?? {}) as Record<string, unknown>;
    const itemKey = (raw.id as string) || (raw.key as string) || candidate.cslId || "";
    candidate.cslData = {
      ...(candidate.cslData ?? {}),
      zoteroOrigin: { itemKey, version: lastSyncVersion, lastImportedFields: snapshotSourceFields(candidate) } satisfies ZoteroOrigin,
    };
  });
  const exactIndices = new Set(result.review.exactDuplicates.map((row) => row.candidateIndex));
  result.sources.forEach((candidate, candidateIndex) => {
    if (exactIndices.has(candidateIndex)) return;
    const candidateKey = (candidate.cslData?.zoteroOrigin as ZoteroOrigin | undefined)?.itemKey || candidate.cslId;
    if (!candidateKey) return;
    const matchedSourceIds: string[] = [];
    for (const source of currentSources) {
      const origin = source.cslData?.zoteroOrigin as ZoteroOrigin | undefined;
      if ((origin?.itemKey && origin.itemKey === candidateKey) || (source.cslId && source.cslId === candidateKey)) matchedSourceIds.push(source.id);
    }
    if (matchedSourceIds.length > 0) {
      exactIndices.add(candidateIndex);
      result.review.newSources = result.review.newSources.filter((row) => row.candidateIndex !== candidateIndex);
      result.review.possibleMatches = result.review.possibleMatches.filter((row) => row.candidateIndex !== candidateIndex);
      result.review.exactDuplicates.push({ candidateIndex, candidate, existingSourceIds: matchedSourceIds, matchedBy: ["external-id"] });
    }
  });
  for (const row of result.review.exactDuplicates as ZoteroExactDuplicateRow[]) {
    const matchedSource = currentSources.find((s) => row.existingSourceIds.includes(s.id));
    if (matchedSource) row.diff3 = computeZotero3WayDiff(matchedSource, row.candidate);
  }
  result.existingSources = [...currentSources];
  return result as ZoteroImportResult;
}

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
type Dice = ReturnType<typeof dice>;

// Ids Zotero gives (own account, a library that never synced, a group), plain keys, a number, and nothing.
const id = (d: Dice, spread: number) => d.one([
  `http://zotero.org/users/12/items/K${d.upTo(spread)}`, `http://zotero.org/users/local/AbC/items/K${d.upTo(spread)}`, `http://zotero.org/groups/9/items/K${d.upTo(spread)}`,
  `K${d.upTo(spread)}`, `k${d.upTo(spread)}`, d.upTo(spread), "", undefined,
]);
const item = (d: Dice, spread: number): Record<string, unknown> => ({
  id: id(d, spread), ...(d.chance(0.3) ? { key: `K${d.upTo(spread)}` } : {}),
  type: d.one(["book", "article-journal", "strange"]), title: d.one(["", "Rivers", " rivers ", "河流", `Alone ${d.upTo(200)}`, `Alone ${d.upTo(200)}`]),
  ...(d.chance(0.7) ? { author: [{ family: d.one(["Abbott", "Eze", ""]), given: "Ann" }] } : {}),
  ...(d.chance(0.7) ? { issued: { "date-parts": [[d.one([2019, 2020])]] } } : {}),
  ...(d.chance(0.3) ? { DOI: d.one(["10.1234/a", "10.1234/B", "10.1234/b", "", "bad"]) } : {}),
  ...(d.chance(0.3) ? { publisher: d.one(["Press", "Other Press", ""]) } : {}),
});
/** What an earlier refresh left: kept as it came, changed by hand, its key changed or lost, or never from Zotero. Two may share an id. */
const kept = (d: Dice, spread: number, size: number): Source[] =>
  previewZoteroChanges([], Array.from({ length: size }, () => ({ ...item(d, spread), title: d.one(["Rivers", "河流", `Alone ${d.upTo(200)}`]) })), 3).sources.map((draft, i) => {
    const source = { ...draft, id: `s${d.chance(0.1) ? d.upTo(size) : i}` } as Source;
    if (d.chance(0.2)) source.publisher = "Changed by hand";
    if (d.chance(0.2)) source.title = "";
    if (d.chance(0.2)) source.cslId = `K${d.upTo(spread)}`;
    if (d.chance(0.2)) delete source.cslId;
    if (d.chance(0.2)) (source.cslData!.zoteroOrigin as ZoteroOrigin).itemKey = d.one(["", `K${d.upTo(spread)}`, undefined]);
    if (d.chance(0.2)) delete source.cslData;
    return source;
  });

describe("previewZoteroChanges against the preview of every pair", () => {
  it("gives the same rows, order and differences for 300 messy refreshes", () => {
    let promoted = 0, several = 0, fresh = 0, possible = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const d = dice(seed), spread = d.one([5, 40]);
      const sources = kept(d, spread, d.upTo(30));
      const items = Array.from({ length: d.upTo(30) }, () => item(d, spread));
      if (items.length && d.chance(0.5)) items.push(items[0]); // Zotero lists the same item twice
      const got = previewZoteroChanges(sources, items, 4);
      expect(got, `refresh ${seed}`).toEqual(everyPair(sources, items, 4));
      const reviewed = new Set(parseCslJson(JSON.stringify(items), sources).review.exactDuplicates.map((row) => row.candidateIndex));
      promoted += got.review.exactDuplicates.filter((row) => !reviewed.has(row.candidateIndex)).length;
      several += got.review.exactDuplicates.filter((row) => row.existingSourceIds.length > 1).length;
      fresh += got.review.newSources.length;
      possible += got.review.possibleMatches.length;
    }
    for (const count of [promoted, several, fresh, possible]) expect(count).toBeGreaterThan(200); // every sort of row was there
  });

  it("reads each source a fixed number of times, however many items Zotero sends", () => {
    let reads = 0;
    const source = (i: number): Source => {
      const own = { id: `s${i}`, kind: "book" as const, title: `Study ${i}`, authors: [] };
      return Object.defineProperty(own, "cslId", { enumerable: true, get: () => { reads++; return `http://zotero.org/users/local/AbC/items/K${i}`; } });
    };
    const items = Array.from({ length: 200 }, (_, i) => ({ id: `http://zotero.org/users/local/AbC/items/K${i * 2}`, type: "book", title: `Another ${i}` }));
    const { review } = previewZoteroChanges(Array.from({ length: 200 }, (_, i) => source(i)), items, 4);
    expect(review.exactDuplicates).toHaveLength(100);
    expect(reads).toBeLessThanOrEqual(200 * 10);
  });
});
