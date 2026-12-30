import { describe, expect, it, vi } from "vitest";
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

  it("finds a quotation with typing slips as close, with [sic] or a bracketed word in it too", () => {
    const doc = docOf([["one two thrxe four five six sevxn eight nine ten"]]);
    for (const text of ["one two three four five [sic] six seven eight nine ten", "one two three four five six seven eight [of them] nine ten"]) {
      const r = matchQuotation(doc, { text });
      expect(r.kind).toBe("close");
      expect(r.score).toBeCloseTo(0.8, 5);
      expect(r.diff?.filter((d) => d.op !== "same")).toEqual([{ op: "changed", mine: "three", pdf: "thrxe" }, { op: "changed", mine: "seven", pdf: "sevxn" }]);
    }
    // Nothing but words in brackets leaves nothing to compare.
    expect(matchQuotation(doc, { text: "[words of my own that are not there at all]" }).kind).toBe("not-found");
  });

  it("keeps the bracketed words of the source itself, copied faithfully, when there is a slip elsewhere", () => {
    const cases = [
      ["the governor wrote that he [John Winthrop] had seen the ships leave the harbour", "ships", "ship"],
      ["he said [in the Second Letter] that the king was ded and gone", "ded", "dead"],
      ["the men [and women] of the town votd for peace", "votd", "voted"],
      ["we hold these truths [sic] to be self evident that all", "truths", "truth"],
    ];
    for (const [printed, pdf, mine] of cases) {
      const r = matchQuotation(docOf([[printed]]), { text: printed.replace(pdf, mine) });
      expect(r.kind).toBe("close");
      expect(r.diff?.filter((d) => d.op !== "same")).toEqual([{ op: "changed", mine, pdf }]);
      // The brackets were compared here, so nothing may say that they were not.
      expect(r.notes).toEqual([]);
    }
  });

  const TEN = "one two three four five six seven eight nine ten";
  it("(g) one changed word in ten is close with score 0.9 and one changed entry", () => {
    const doc = docOf([[`xx ${TEN.replace("five", "fyve")} yy`]]);
    const r = matchQuotation(doc, { text: TEN });
    expect(r.kind).toBe("close");
    expect(r.score).toBeCloseTo(0.9, 5);
    const changed = r.diff?.filter((d) => d.op !== "same") ?? [];
    expect(changed).toEqual([{ op: "changed", mine: "five", pdf: "fyve" }]);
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

  it("(i2) takes a page inside a cited range as the cited page, short ranges too", () => {
    const sentence = "The unmistakable sentence is right here";
    const doc = docOf([FILLER, FILLER, [sentence], FILLER]);
    for (const locator of ["2-3", "2–3", "pp. 2–3", "3–4"]) expect(matchQuotation(doc, { text: sentence, locator }).pageNote).toBe("same");
    expect(matchQuotation(doc, { text: sentence, locator: "1-2" })).toMatchObject({ pageNote: "differs", citedLabel: "1" });
    // Chicago leaves out the figures a range's second number shares with its first: 321–23 is 321 to 323.
    const later = docOf([FILLER, FILLER, [sentence]], ["321", "322", "323"]);
    expect(matchQuotation(later, { text: sentence, locator: "321–23" }).pageNote).toBe("same");
    // An excerpt may end before the range does.
    expect(matchQuotation(later, { text: sentence, locator: "321–28" }).pageNote).toBe("same");
    // The same words on the page before the cited one do not make the citation wrong.
    const twice = docOf([[sentence], [sentence]]);
    expect(matchQuotation(twice, { text: sentence, locator: "2" })).toMatchObject({ pageNote: "same", found: { page: 1 } });
  });

  it("(i3) does not take the short first piece of an elided quotation from a page before the passage", () => {
    const doc = docOf([["The weather was bad that day"], ["The old house stood at the end of the lane"]]);
    for (const locator of ["", "2"]) {
      const r = matchQuotation(doc, { text: "The … at the end of the lane", locator });
      expect(r).toMatchObject({ kind: "marked", pageNote: locator ? "same" : "not-cited", found: { page: 1, start: 0 } });
    }
  });

  it("(i4) keeps an elided quotation that runs over a page break on the page it starts on, when that page is cited", () => {
    const doc = docOf([FILLER, ["The committee refused every offer and he left"], ["the room before the vote was taken"], FILLER]);
    for (const locator of ["2", "2-3"]) {
      const r = matchQuotation(doc, { text: "The committee … the vote was taken", locator });
      expect(r).toMatchObject({ kind: "marked", pageNote: "same", found: { page: 1, start: 0 } });
    }
    const short = "The … the vote was taken";
    expect(matchQuotation(doc, { text: short, locator: "2" })).toMatchObject({ kind: "marked", pageNote: "same", found: { page: 1, start: 0 } });
    expect(matchQuotation(doc, { text: short, locator: "3" })).toMatchObject({ pageNote: "same", found: { page: 2, start: 0 } });
    // A common first word on the cited page does not make a page right when the rest stands far from it.
    const far = docOf([["The weather was bad"], ["The day was long"], FILLER, FILLER, ["The old house stood at the end of the lane"]]);
    expect(matchQuotation(far, { text: "The … at the end of the lane", locator: "2" })).toMatchObject({ pageNote: "differs", found: { page: 4 } });
  });

  it("(i5) marks the whole of an elided passage that stands on one page", () => {
    const lane = "The old house stood at the end of the lane";
    for (const locator of ["", "1"]) {
      expect(matchQuotation(docOf([[lane]]), { text: "The … of the lane", locator }).found).toMatchObject({ page: 0, start: 0, end: lane.length });
    }
  });

  it("(i6) reads lists, every kind of dash, ranges that begin before an excerpt and ranges of labels that hold a dash", () => {
    const sentence = "The unmistakable sentence is right here";
    const note = (doc: DocumentText, locator: string) => matchQuotation(doc, { text: sentence, locator }).pageNote;
    const doc = docOf([FILLER, FILLER, FILLER, [sentence], FILLER, FILLER]);
    for (const locator of ["2, 4", "2-3, 4", "pp. 2 and 4", "2; 4–5", "2\u22124", "2\u20114", "2--4"]) expect([locator, note(doc, locator)]).toEqual([locator, "same"]);
    for (const locator of ["2, 6", "2-3", "2, n. 4", "5\u22126"]) expect([locator, note(doc, locator)]).toEqual([locator, "differs"]);
    // The words also stand between the two pages of a list: the cited one is the one that counts.
    expect(matchQuotation(docOf([FILLER, FILLER, [sentence], [sentence]]), { text: sentence, locator: "2, 4" })).toMatchObject({ pageNote: "same", found: { page: 3 } });
    const excerpt = docOf([FILLER, [sentence], FILLER], ["320", "321", "322"]);
    for (const locator of ["319-22", "318–325", "319–21"]) expect([locator, note(excerpt, locator)]).toEqual([locator, "same"]);
    for (const locator of ["318-20", "310-15"]) expect([locator, note(excerpt, locator)]).toEqual([locator, "differs"]);
    const printed = docOf([FILLER, FILLER, [sentence], FILLER], ["A-1", "A-2", "A-3", "A-4"]);
    for (const locator of ["A-3", "A-1–A-3", "pp. A-2-A-4", "A-1, A-3"]) expect([locator, note(printed, locator)]).toEqual([locator, "same"]);
    expect(note(printed, "A-1–A-2")).toBe("differs");
    const roman = docOf([FILLER, FILLER, [sentence], FILLER], ["i", "ii", "iii", "1"]);
    for (const locator of ["i-iii", "ii–1", "1, iii"]) expect([locator, note(roman, locator)]).toEqual([locator, "same"]);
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

  it("(m) says not-found with the out-of-order note", () => {
    const doc = docOf([["The old house stood at the end of the lane"]]);
    const r = matchQuotation(doc, { text: "completely different words appear in this one" });
    expect(r.kind).toBe("not-found");
    expect(r.notes).toContain(NOTE_OUT_OF_ORDER);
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

  it("lays a quotation only over the places that can hold it, not over the whole PDF", () => {
    const pages = Array.from({ length: 60 }, (_, p) => Array.from({ length: 20 }, (_, l) => `alpha${p} beta${l} gamma${p + l} delta${p * l} epsilon${l - p}`));
    const doc = docOf(pages);
    let laid = 0;
    vi.stubGlobal("Int32Array", class extends Int32Array {
      constructor(length: number) {
        super(length);
        laid = Math.max(laid, length);
      }
    });
    try {
      const close = matchQuotation(doc, { text: "alpha40 beta7 gamma47 changed280 epsilon-33 alpha40 beta8 gamma48 delta320 epsilon-32" });
      expect(close.kind).toBe("close");
      expect(close.found?.page).toBe(40);
      expect(matchQuotation(doc, { text: "none of these words is anywhere in the whole of this PDF" }).kind).toBe("not-found");
    } finally {
      vi.unstubAllGlobals();
    }
    expect(laid).toBeGreaterThan(0);
    expect(laid).toBeLessThan(50); // the PDF has 6,000 words
  });

  it("gives the answer that laying the quotation over every word of the PDF gives", () => {
    let seed = 1;
    const int = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const seen: Record<string, number> = {};
    for (let round = 0; round < 1500; round++) {
      const letters = [3, 6, 30][round % 3]; // few different words: many places equally near, and pieces that stand everywhere
      const words = Array.from({ length: 20 + int(200) }, () => `w${int(letters)}`);
      const quote = words.slice(int(words.length - 5)).slice(0, 1 + int(40));
      const changes = Math.floor(quote.length / 5) - 1 + int(4); // from one fewer than allowed to two more
      for (let c = 0; c < changes; c++) quote.splice(int(quote.length), int(2), ...Array.from({ length: int(2) }, () => `w${int(letters + 2)}`));
      if (quote.length === 0) continue;
      const fit = bestAlignment(quote, words);
      const kind = fit.cost === 0 ? "exact" : fit.cost * 5 <= quote.length ? "close" : "not-found";
      const start = words.slice(0, fit.start).join(" ").length + (fit.start > 0 ? 1 : 0);
      const end = words.slice(0, fit.end).join(" ").length;
      const r = matchQuotation(docOf([[words.join(" ")]]), { text: quote.join(" ") });
      expect({ kind: r.kind, score: r.score, start: r.found?.start, end: r.found?.end }).toEqual(
        kind === "not-found" ? { kind } : { kind, score: kind === "close" ? 1 - fit.cost / quote.length : undefined, start, end },
      );
      seen[kind] = (seen[kind] ?? 0) + 1;
    }
    expect(Math.min(seen.exact, seen.close, seen["not-found"])).toBeGreaterThan(100);
  });

  it("compares against 300 pages in a few seconds at most", () => {
    const pages = Array.from({ length: 300 }, (_, p) => Array.from({ length: 40 }, (_, l) => `page ${p} line ${l} has some ordinary words in it for the test`));
    const doc = docOf(pages);
    const t0 = performance.now();
    const exact = matchQuotation(doc, { text: "page 299 line 20 has some ordinary words" });
    const close = matchQuotation(doc, { text: "page 150 line 7 has some ordinary changed words in it" });
    const ms = performance.now() - t0;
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
