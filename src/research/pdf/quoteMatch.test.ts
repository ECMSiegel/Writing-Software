import { describe, expect, it } from "vitest";
import { buildPageText, type DocumentText, type PdfTextItem } from "./pageText";
import { bestAlignment, diffAlignment, matchQuotation, NOTE_BRACKET, NOTE_BRACKET_LETTER, NOTE_NOTHING, NOTE_OMISSION, NOTE_OUT_OF_ORDER, NOTE_SIC } from "./quoteMatch";

const SIZE = { width: 600, height: 800 };

function line(str: string, n: number): PdfTextItem {
  return { str, hasEOL: true, transform: [12, 0, 0, 12, 50, 700 - n * 14], width: str.length * 6, height: 12 };
}

/** A document from lines of text, one array per page. */
function docOf(pages: string[][], labels: string[] | null = null): DocumentText {
  const built = pages.map((lines, i) => buildPageText(i, lines.map(line), SIZE));
  return { assetId: "a", pageCount: pages.length, labels, pages: built, hasText: built.some((p) => !p.empty) };
}

const FILLER = ["Nothing here matters at all", "A second filler line of words"];

describe("matchQuotation", () => {
  it("(a) finds an exact passage on the cited page", () => {
    const doc = docOf([FILLER, ["The old house stood at the end of the lane.", "Nobody lived there."], FILLER]);
    const r = matchQuotation(doc, { text: "The old house stood at the end of the lane.", locator: "2" });
    expect(r.kind).toBe("exact");
    expect(r.pageNote).toBe("same");
    expect(r.found?.page).toBe(1);
    expect(r.found?.label).toBe("2");
  });

  it("(b) ignores case, curly quotes and an extra comma", () => {
    const doc = docOf([["He said it was \"quite fine\" and left"]]);
    const r = matchQuotation(doc, { text: "he said, it was “quite fine” and LEFT" });
    expect(r.kind).toBe("exact");
  });

  it("(c) matches line-end hyphenation in the PDF", () => {
    const doc = docOf([["The govern-", "ment of the colony was well-", "known to all."]]);
    expect(matchQuotation(doc, { text: "The government of the colony" }).kind).toBe("exact");
  });

  it("(d) matches well-known and wellknown against a hyphen at a line end", () => {
    const doc = docOf([["The govern-", "ment of the colony was well-", "known to all."]]);
    const spelled = matchQuotation(doc, { text: "colony was well-known to all" });
    expect(spelled.kind).toBe("exact");
    expect(spelled.found?.variant).toBe("kept");
    const joined = matchQuotation(doc, { text: "colony was wellknown to all" });
    expect(joined.kind).toBe("exact");
    expect(joined.found?.variant).toBe("joined");
  });

  it("(e) marks a quotation whose segments are in order and separated by an ellipsis", () => {
    const doc = docOf([["The old house stood at the end of the lane", "where nobody lived"]]);
    for (const dots of ["…", "...", ". . ."]) {
      const r = matchQuotation(doc, { text: `The old house ${dots} at the end of the lane` });
      expect(r.kind).toBe("marked");
      expect(r.notes).toContain(NOTE_OMISSION);
    }
    const wrong = matchQuotation(doc, { text: "at the end of the lane … The old house" });
    expect(wrong.kind).not.toBe("marked");
  });

  it("(f) marks [sic] and a bracketed first letter", () => {
    const doc = docOf([["the governor was seen at the market"]]);
    const sic = matchQuotation(doc, { text: "the governer [sic] was seen" });
    expect(sic.kind).not.toBe("exact");
    const ok = matchQuotation(doc, { text: "the governor [sic] was seen at the market" });
    expect(ok.kind).toBe("marked");
    expect(ok.notes).toContain(NOTE_SIC);
    const letter = matchQuotation(doc, { text: "[T]he governor was seen" });
    expect(letter.kind).toBe("marked");
    expect(letter.notes).toContain(NOTE_BRACKET_LETTER);
    const bracket = matchQuotation(doc, { text: "the governor [the king's man] was seen" });
    expect(bracket.kind).toBe("marked");
    expect(bracket.notes).toContain(NOTE_BRACKET);
  });

  const TEN = "one two three four five six seven eight nine ten";
  it("(g) one changed word in ten is close with score 0.9 and one changed entry", () => {
    const doc = docOf([[`xx ${TEN.replace("five", "FIVE")} yy`.replace("FIVE", "fyve")]]);
    const r = matchQuotation(doc, { text: TEN });
    expect(r.kind).toBe("close");
    expect(r.score).toBeCloseTo(0.9, 5);
    const changed = r.diff?.filter((d) => d.op !== "same") ?? [];
    expect(changed).toEqual([{ op: "changed", mine: "five", pdf: "fyve" }]);
    expect(r.pdfText).toContain("fyve");
  });

  it("(h) two changed words in ten are close, three are not found", () => {
    const two = docOf([["one two thrxe four five six sevxn eight nine ten"]]);
    const r2 = matchQuotation(two, { text: TEN });
    expect(r2.kind).toBe("close");
    expect(r2.score).toBeCloseTo(0.8, 5);
    const three = docOf([["one two thrxe four fivx six sevxn eight nine ten"]]);
    expect(matchQuotation(three, { text: TEN }).kind).toBe("not-found");
  });

  it("(i) says when the words are on another page than the cited one", () => {
    const doc = docOf([FILLER, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER, FILLER, ["The unmistakable sentence is right here"]]);
    const r = matchQuotation(doc, { text: "The unmistakable sentence is right here", locator: "12" });
    expect(r.kind).toBe("exact");
    expect(r.pageNote).toBe("differs");
    expect(r.citedLabel).toBe("12");
    expect(r.found?.page).toBe(13);
  });

  it("(j) says no page was cited", () => {
    const doc = docOf([["The unmistakable sentence is right here"]]);
    expect(matchQuotation(doc, { text: "The unmistakable sentence is right here" }).pageNote).toBe("not-cited");
  });

  it("(k) finds a quotation that runs across a page break", () => {
    const doc = docOf([["Some lead in and then the last words of the page are these"], ["followed by the start of the next page and more"]]);
    const r = matchQuotation(doc, { text: "last words of the page are these followed by the start of the next page", locator: "1" });
    expect(r.kind).toBe("exact");
    expect(r.found?.page).toBe(0);
    expect(r.pageNote).toBe("same");
  });

  it("(l) says no-text for a document without text", () => {
    const doc = docOf([[], []]);
    expect(doc.hasText).toBe(false);
    expect(matchQuotation(doc, { text: "anything at all" }).kind).toBe("no-text");
  });

  it("(m) says not-found with the out-of-order note", () => {
    const doc = docOf([["The old house stood at the end of the lane"]]);
    const r = matchQuotation(doc, { text: "completely different words appear in this one" });
    expect(r.kind).toBe("not-found");
    expect(r.notes).toContain(NOTE_OUT_OF_ORDER);
  });

  it("(n) does not find a column of a page drawn row by row (documented limit)", () => {
    const doc = docOf([
      ["LEFT COLUMN: the first thought of", "RIGHT COLUMN: a second line of", "LEFT COLUMN: the argument goes on", "RIGHT COLUMN: another view begins", "LEFT COLUMN: and ends here.", "RIGHT COLUMN: and stops there."],
    ]);
    expect(matchQuotation(doc, { text: "the first thought of the argument goes on and ends here" }).kind).toBe("not-found");
  });

  it("(o) matches Arabic text that the reader wrote with lam and alef swapped", () => {
    const doc = docOf([["السالم عليكم"]]);
    expect(matchQuotation(doc, { text: "السلام عليكم" }).kind).toBe("exact");
  });

  it("(p) approximates a long quotation only near the cited page", () => {
    const words = Array.from({ length: 160 }, (_, i) => `word${i}`);
    const changed = [...words];
    changed[80] = "different";
    const rows = (list: string[]) => Array.from({ length: 16 }, (_, r) => list.slice(r * 10, r * 10 + 10).join(" "));
    const farPages = [...Array.from({ length: 6 }, () => FILLER), rows(changed)];
    const far = docOf(farPages);
    expect(matchQuotation(far, { text: words.join(" "), locator: "1" }).kind).toBe("not-found");
    const near = docOf([FILLER, rows(changed), FILLER]);
    const r = matchQuotation(near, { text: words.join(" "), locator: "2" });
    expect(r.kind).toBe("close");
    expect(r.found?.page).toBe(1);
  });

  it("returns not-found with a note for an empty quotation", () => {
    const r = matchQuotation(docOf([FILLER]), { text: "  “ ” " });
    expect(r.kind).toBe("not-found");
    expect(r.notes).toContain(NOTE_NOTHING);
  });

  it("reads a label locator such as roman numerals", () => {
    const doc = docOf([FILLER, ["The preface says something odd here"], FILLER], ["i", "ii", "iii"]);
    const r = matchQuotation(doc, { text: "The preface says something odd here", locator: "ii" });
    expect(r.pageNote).toBe("same");
  });

  it("compares against 300 pages in a few seconds at most", () => {
    const pages = Array.from({ length: 300 }, (_, p) => Array.from({ length: 40 }, (_, l) => `page ${p} line ${l} has some ordinary words in it for the test`));
    const doc = docOf(pages);
    const t0 = performance.now();
    const exact = matchQuotation(doc, { text: "page 299 line 20 has some ordinary words" });
    const close = matchQuotation(doc, { text: "page 150 line 7 has some ordinary changed words in it" });
    const ms = performance.now() - t0;
    console.log(`matchQuotation on 300 pages: exact + close in ${ms.toFixed(0)} ms`);
    expect(exact.kind).toBe("exact");
    expect(close.kind).toBe("close");
    expect(ms).toBeLessThan(10_000);
  });
});

describe("word alignment", () => {
  it("finds the cheapest stretch and its cost", () => {
    const stream = "a b c d e f g h".split(" ");
    expect(bestAlignment("c d x f".split(" "), stream)).toEqual({ cost: 1, start: 2, end: 6 });
    expect(bestAlignment("c d e".split(" "), stream)).toEqual({ cost: 0, start: 2, end: 5 });
  });
  it("lists the differences word by word", () => {
    expect(diffAlignment(["c", "d", "x", "f"], ["c", "d", "e", "f"])).toEqual([
      { op: "same", mine: 0, pdf: 0, count: 2 },
      { op: "changed", mine: 2, pdf: 2, count: 1 },
      { op: "same", mine: 3, pdf: 3, count: 1 },
    ]);
    expect(diffAlignment(["a", "b", "c"], ["a", "c"]).map((d) => d.op)).toEqual(["same", "removed", "same"]);
    expect(diffAlignment(["a", "c"], ["a", "b", "c"]).map((d) => d.op)).toEqual(["same", "added", "same"]);
  });
});
