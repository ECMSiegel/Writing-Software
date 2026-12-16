import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { documentTextFromPages, forgetDocumentText, loadDocumentText } from "./documentText";
import { buildPageText, type PdfTextItem } from "./pageText";
import { searchDocument, searchPageText } from "./search";

const SIZE = { width: 600, height: 800 };

function line(str: string, n: number): PdfTextItem {
  return { str, hasEOL: true, transform: [12, 0, 0, 12, 50, 700 - n * 14], width: str.length * 6, height: 12 };
}
const pageOf = (lines: string[], index = 0) => buildPageText(index, lines.map(line), SIZE);
const docOf = (pages: string[][], labels: string[] | null = null) =>
  documentTextFromPages("a", pages.map((lines, i) => pageOf(lines, i)), labels);
const shown = (doc: ReturnType<typeof docOf>, hit: { page: number; variant: "joined" | "kept"; start: number; end: number }) =>
  doc.pages[hit.page].text(hit.variant).text.slice(hit.start, hit.end);

describe("searchPageText", () => {
  it("finds a phrase in another case, in a plain copy and in a hyphen-split copy of one document", () => {
    const doc = docOf([["The interpretation of historical documents is hard.", "A line", "and the interpre-", "tation of historical documents again."]]);
    const hits = searchDocument(doc, "Interpretation of historical documents");
    expect(hits).toHaveLength(2);
    expect(hits.map((h) => shown(doc, h))).toEqual(["interpretation of historical documents", "interpretation of historical documents"]);
  });

  it("finds well-known in the kept form and wellknown in the joined form, each once", () => {
    const page = pageOf(["It was well-", "known to all, and well-known again."]);
    const kept = searchPageText(page, "well-known");
    expect(kept.some((h) => h.variant === "kept")).toBe(true);
    const joined = searchPageText(page, "wellknown");
    expect(joined).toHaveLength(1);
    expect(joined[0].variant).toBe("joined");
    // The same place found by both forms is one hit with the joined range.
    const plain = searchPageText(pageOf(["nothing but government here"]), "government");
    expect(plain).toHaveLength(1);
    expect(plain[0].variant).toBe("joined");
  });

  it("matches a query with two spaces and a newline, and curly quotes against straight ones", () => {
    const page = pageOf(["He said \"quite fine\" and left"]);
    expect(searchPageText(page, "said  \n “quite fine”")).toHaveLength(1);
  });

  it("matches pointed Hebrew to unpointed text and the reverse", () => {
    const unpointed = pageOf(["שלום עולם"]);
    expect(searchPageText(unpointed, "שָׁלוֹם")).toHaveLength(1);
    const pointed = pageOf(["שָׁלוֹם עוֹלָם"]);
    expect(searchPageText(pointed, "שלום")).toHaveLength(1);
  });

  it("matches an Arabic word written with the lam-alef swapped", () => {
    const page = pageOf(["السالم عليكم"]);
    expect(searchPageText(page, "السلام")).toHaveLength(1);
  });

  it("returns nothing for an empty or all-space query", () => {
    const page = pageOf(["some words"]);
    expect(searchPageText(page, "")).toEqual([]);
    expect(searchPageText(page, "  \n ")).toEqual([]);
  });

  it("does not report overlapping copies", () => {
    expect(searchPageText(pageOf(["aaaa"]), "aa")).toHaveLength(2);
  });
});

describe("searchDocument", () => {
  const phrase = "the red lantern";
  const pages = Array.from({ length: 12 }, (_, i) => (i === 1 || i === 4 || i === 8 ? [`Page ${i + 1} holds ${phrase} twice`, `and ${phrase} once more`] : [`Page ${i + 1} is plain`]));

  it("gives the hits in page then offset order with printed labels and snippets", () => {
    const doc = docOf(pages, Array.from({ length: 12 }, (_, i) => `p${i + 1}`));
    const hits = searchDocument(doc, phrase);
    expect(hits).toHaveLength(6);
    expect(hits.map((h) => h.page)).toEqual([1, 1, 4, 4, 8, 8]);
    expect(hits[0].start).toBeLessThan(hits[1].start);
    expect(hits[0].label).toBe("p2");
    expect(hits[0].snippet).toContain(phrase);
    expect(hits[0].snippet).toBe(hits[0].snippet.trim());
  });

  it("stops at the limit and at an abort between pages", () => {
    const doc = docOf(pages);
    expect(searchDocument(doc, phrase, { limit: 3 })).toHaveLength(3);
    const controller = new AbortController();
    controller.abort();
    expect(searchDocument(doc, phrase, { signal: controller.signal })).toEqual([]);
  });

  it("searches 300 pages quickly", () => {
    const big = docOf(Array.from({ length: 300 }, (_, i) => [`Filler page ${i}`, i % 100 === 50 ? "the needle is here" : "no match"]));
    const started = performance.now();
    expect(searchDocument(big, "needle")).toHaveLength(3);
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

// FX-13 (ledger FX-l): reproduced, not a search fault. The Typst sample's pointed line makes the unpointed word 4 times
// on the page but its text layer holds "\u05dd\u05b8\u05dc\u05dc\u05dc\u05b9\u05d5\u05dd" where the word is: a final mem, three lameds, a vav and a final mem
// (no shin), so no comparing rule can match it. Both queries therefore find only the three plain lines. The cause is
// the PDF's own text (its character map), recorded in docs/limitations.md; the day the engine writes the text right,
// this expectation changes to 4 (notes/FX-13.md).
describe("a real right-to-left PDF (the Typst Hebrew sample)", () => {
  vi.setConfig({ testTimeout: 30000 });
  afterEach(() => forgetDocumentText());

  it("finds the unpointed and the pointed word in the three plain lines; the pointed line's own text has no shin to match", async () => {
    const bytes = new Uint8Array(readFileSync("src/research/pdf/fixtures/rtl-sample.pdf"));
    const doc = await loadDocumentText("p", "rtl-sample", { readBytes: async () => bytes });
    const text = doc.pages.map((page) => page.text("joined").text).join("\n");
    expect(text).toContain("\u05dd\u05b8\u05dc\u05dc\u05dc\u05b9\u05d5\u05dd"); // the pointed word as the reader gives it
    expect(searchDocument(doc, "שלום")).toHaveLength(3);
    expect(searchDocument(doc, "שָׁלוֹם")).toHaveLength(3);
  });
});
