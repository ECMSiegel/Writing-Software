import { describe, expect, it } from "vitest";
import type { PdfHighlight, ResearchData } from "../types";
import { NORMALISER_VERSION } from "./normalise";
import { buildPageText, type PageText, type PdfTextItem } from "./pageText";
import { isPdfHighlight } from "./highlightShape";
import {
  MAX_HIGHLIGHTS_PER_PDF,
  MAX_HIGHLIGHTS_PER_PROJECT,
  addHighlight,
  highlightsFor,
  makeHighlight,
  removeHighlight,
  resolveHighlight,
} from "./highlights";

const SIZE = { width: 600, height: 800 };
function item(str: string, y: number): PdfTextItem {
  return { str, hasEOL: true, transform: [12, 0, 0, 12, 50, y], width: str.length * 6, height: 12 };
}
function pageOf(lines: string[], index = 0): PageText {
  return buildPageText(index, lines.map((line, n) => item(line, 700 - n * 14)), SIZE);
}

const PHRASE = "interpretation of historical documents";
const BASE = [
  "The editor insisted that interpretation of historical documents",
  "requires patience and care. A second reading follows.",
];
const research = (highlights?: unknown[]): ResearchData =>
  ({ sources: [], notes: [], footnotes: [], ...(highlights ? { highlights } : {}) }) as ResearchData;

function made(page: PageText, phrase = PHRASE, assetId = "asset-1"): PdfHighlight {
  const start = page.joined.text.indexOf(phrase);
  return makeHighlight(page, "source-1", assetId, start, start + phrase.length, page.rectsFor("joined", start, start + phrase.length));
}
const sample = (id: string, assetId = "asset-1"): PdfHighlight => ({
  id, v: NORMALISER_VERSION, assetId, holderId: "h", page: 0, start: 0, end: 3, text: "abc", before: "", after: " d",
  rects: [[0.1, 0.1, 0.2, 0.02]], createdAt: "2026-12-10T10:00:00.000Z",
});

describe("makeHighlight", () => {
  it("records the page text, the context and the version", () => {
    const page = pageOf(BASE);
    const start = page.joined.text.indexOf(PHRASE);
    const hl = made(page);
    expect(hl.text).toBe(page.joined.text.slice(start, start + PHRASE.length));
    expect(hl.text).toBe(PHRASE);
    expect(hl.start).toBe(start);
    expect(hl.end).toBe(start + PHRASE.length);
    expect(hl.before.length).toBeLessThanOrEqual(30);
    expect(hl.after.length).toBeLessThanOrEqual(30);
    expect(hl.before).toBe(page.joined.text.slice(Math.max(0, start - 30), start));
    expect(hl.after).toBe(page.joined.text.slice(start + PHRASE.length, start + PHRASE.length + 30));
    expect(hl.v).toBe(NORMALISER_VERSION);
    expect(hl.page).toBe(0);
    expect(hl.assetId).toBe("asset-1");
    expect(hl.holderId).toBe("source-1");
    expect(hl.rects.length).toBeGreaterThan(0);
    expect(hl.id).toBeTruthy();
    expect(Number.isNaN(Date.parse(hl.createdAt))).toBe(false);
    expect(isPdfHighlight(hl)).toBe(true);
  });
  it("keeps the context short at the start of the page and gives each highlight its own id", () => {
    const page = pageOf(["alpha beta gamma"]);
    const a = makeHighlight(page, "h", "a", 0, 5, []);
    const b = makeHighlight(page, "h", "a", 0, 5, []);
    expect(a.before).toBe("");
    expect(a.after).toBe(" beta gamma");
    expect(a.id).not.toBe(b.id);
  });
});

describe("resolveHighlight", () => {
  it("uses the stored offsets on the same page", () => {
    const page = pageOf(BASE);
    const hl = made(page);
    expect(resolveHighlight(hl, page)).toEqual({ start: hl.start, end: hl.end, how: "offsets" });
  });
  it("re-finds the text with its context when a running head moved the offsets", () => {
    const hl = made(pageOf(BASE));
    const moved = pageOf(["CHAPTER NINE -- ON EDITING", ...BASE]);
    const found = resolveHighlight(hl, moved)!;
    expect(found.how).toBe("refound-with-context");
    expect(found.start).not.toBe(hl.start);
    expect(moved.joined.text.slice(found.start, found.end)).toBe(PHRASE);
  });
  it("re-finds the text alone when the words around it changed", () => {
    const hl = made(pageOf(BASE));
    const changed = pageOf(["The author insisted that interpretation of historical documents", "demands patience, care and time. Another reading follows."]);
    const found = resolveHighlight(hl, changed)!;
    expect(found.how).toBe("refound-text-only");
    expect(changed.joined.text.slice(found.start, found.end)).toBe(PHRASE);
  });
  it("picks the copy whose context matches when the text appears twice", () => {
    const first = ["we saw the old tower at dawn", "and then the old tower at dusk again"];
    const page = pageOf(first);
    const text = "the old tower";
    const secondAt = page.joined.text.indexOf(text, page.joined.text.indexOf(text) + 1);
    const hl = makeHighlight(page, "h", "a", secondAt, secondAt + text.length, []);
    const moved = pageOf(["RUNNING HEAD", ...first]);
    const found = resolveHighlight(hl, moved)!;
    expect(found.how).toBe("refound-with-context");
    const wanted = moved.joined.text.indexOf(text, moved.joined.text.indexOf(text) + 1);
    expect(found.start).toBe(wanted);
  });
  it("picks the copy nearest the old offsets when no context matches", () => {
    const page = pageOf(["the old tower stands here", "x", "y", "far from the old tower we walked"]);
    const text = "the old tower";
    const secondAt = page.joined.text.lastIndexOf(text);
    const hl = makeHighlight(page, "h", "a", secondAt, secondAt + text.length, []);
    const other = pageOf(["a the old tower b", "x", "y", "z the old tower w"]);
    const found = resolveHighlight(hl, other)!;
    expect(found.how).toBe("refound-text-only");
    expect(found.start).toBe(other.joined.text.lastIndexOf(text));
  });
  it("does not trust offsets made by another normaliser version", () => {
    const page = pageOf(BASE);
    const hl = { ...made(page), v: NORMALISER_VERSION + 1 };
    expect(resolveHighlight(hl, page)).toEqual({ start: hl.start, end: hl.end, how: "refound-with-context" });
  });
  it("returns null when the text is gone", () => {
    const hl = made(pageOf(BASE));
    expect(resolveHighlight(hl, pageOf(["nothing alike on this page"]))).toBeNull();
    expect(resolveHighlight(hl, pageOf([]))).toBeNull();
  });
  it("returns null for a record with no text", () => {
    expect(resolveHighlight({ ...sample("e"), text: "" }, pageOf(BASE))).toBeNull();
  });
});

describe("addHighlight and removeHighlight", () => {
  it("adds one and leaves the input alone", () => {
    const before = research();
    const next = addHighlight(before, sample("one"))!;
    expect(next.highlights?.map((h) => h.id)).toEqual(["one"]);
    expect(before.highlights).toBeUndefined();
    expect(next).not.toBe(before);
  });
  it("holds the caps the plan sets", () => {
    expect([MAX_HIGHLIGHTS_PER_PDF, MAX_HIGHLIGHTS_PER_PROJECT]).toEqual([500, 2000]);
  });
  it("refuses the 501st highlight of one PDF but takes another PDF's", () => {
    const full = research(Array.from({ length: MAX_HIGHLIGHTS_PER_PDF }, (_, n) => sample(`h${n}`)));
    expect(addHighlight(full, sample("over"))).toBeNull();
    expect(addHighlight(full, sample("other", "asset-2"))?.highlights).toHaveLength(MAX_HIGHLIGHTS_PER_PDF + 1);
  });
  it("refuses a highlight past 2,000 in the whole project", () => {
    const all = Array.from({ length: MAX_HIGHLIGHTS_PER_PROJECT }, (_, n) => sample(`h${n}`, `asset-${n % 8}`));
    expect(addHighlight(research(all), sample("over", "asset-new"))).toBeNull();
    expect(addHighlight(research(all.slice(1)), sample("fits", "asset-new"))).not.toBeNull();
  });
  it("removes only the highlight with that id and returns a new object", () => {
    const data = research([sample("a"), sample("b"), sample("c")]);
    const next = removeHighlight(data, "b");
    expect(next.highlights?.map((h) => h.id)).toEqual(["a", "c"]);
    expect(data.highlights).toHaveLength(3);
    expect(next).not.toBe(data);
    expect(removeHighlight(research(), "x").highlights ?? []).toEqual([]);
  });
});

describe("highlightsFor and isPdfHighlight", () => {
  it("returns only the valid highlights of that PDF and never changes the array", () => {
    const list: unknown[] = [sample("a"), { id: "bad", assetId: "asset-1" }, sample("c", "asset-2"), null, sample("d")];
    const copy = JSON.stringify(list);
    const data = research(list);
    expect(highlightsFor(data, "asset-1").map((h) => h.id)).toEqual(["a", "d"]);
    expect(highlightsFor(data, "asset-2").map((h) => h.id)).toEqual(["c"]);
    expect(JSON.stringify(list)).toBe(copy);
    expect(data.highlights).toBe(list);
  });
  it("returns an empty list when there is no research or no highlights", () => {
    expect(highlightsFor(undefined, "asset-1")).toEqual([]);
    expect(highlightsFor(research(), "asset-1")).toEqual([]);
  });
  it("checks every field", () => {
    expect(isPdfHighlight(sample("ok"))).toBe(true);
    const base = sample("ok") as unknown as Record<string, unknown>;
    for (const [key, bad] of [
      ["id", 1], ["v", "1"], ["assetId", null], ["holderId", 3], ["page", -1], ["page", 1.5], ["start", "0"], ["end", 1 / 0],
      ["text", 4], ["before", undefined], ["after", {}], ["rects", "x"], ["rects", [[1, 2, 3]]], ["rects", [[1, 2, 3, NaN]]], ["createdAt", 5],
    ] as const)
      expect(isPdfHighlight({ ...base, [key]: bad }), `${key}=${String(bad)}`).toBe(false);
    expect(isPdfHighlight({ ...base, end: 1, start: 4 })).toBe(false);
    expect(isPdfHighlight(null)).toBe(false);
    expect(isPdfHighlight("x")).toBe(false);
    expect(isPdfHighlight({ ...base, rects: [] })).toBe(true);
  });
});
