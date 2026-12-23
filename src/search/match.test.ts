import { describe, expect, it } from "vitest";
import { foldWords, matchTier } from "./match";
import { wordsFor } from "./words";

const finds = (query: string, ...strong: string[]) => matchTier(query, strong) === 1;

describe("matchTier: word starts in the strong parts", () => {
  it("finds the start of each typed word, in any order", () => {
    expect(finds("doub spac", "Double space")).toBe(true);
    expect(finds("spac doub", "Double space")).toBe(true);
    expect(finds("  double \t  space ", "Double space")).toBe(true);
    expect(finds("double\u00a0space", "Double space")).toBe(true);
    expect(finds("double triple", "Double space")).toBe(false);
  });
  it("does not match inside a word", () => {
    expect(finds("margin", "Remarginalise")).toBe(false);
    expect(finds("margin", "Page margins")).toBe(true);
  });
  it("takes each typed word from any strong part", () => {
    expect(finds("format bold", "Bold", "Format")).toBe(true);
    expect(finds("page set marg", "Document setup", "File", "page setup", "margins")).toBe(true);
  });
  it("gives 1 for everything when nothing is typed", () => {
    for (const query of ["", "   ", "\t\n", "\u00a0", "\u200f"]) {
      expect(matchTier(query, ["Double space"]), JSON.stringify(query)).toBe(1);
      expect(matchTier(query, []), JSON.stringify(query)).toBe(1);
    }
  });
  it("finds nothing for symbols alone, a spacing accent too", () => {
    for (const query of ["...", "-", "---", "'", "?", " $ ", "\u2318", "\u00b4", "\u00a8"])
      expect(matchTier(query, ["Double space...", "? $"], ["Is it - '?"]), JSON.stringify(query)).toBe(0);
  });
  it("stays quick over many rows when a long text is pasted as the search", () => {
    const started = performance.now();
    for (let row = 0; row < 1000; row++) matchTier("bold ".repeat(10000), ["Bold " + row], ["Some help."]);
    expect(performance.now() - started).toBeLessThan(300);
  });
  it("ignores capitals on either side", () => {
    expect(finds("DOUBLE", "double space")).toBe(true);
    expect(finds("double", "DOUBLE SPACE")).toBe(true);
  });
  it("ignores accents on either side, composed or not", () => {
    expect(finds("cafe", "Caf\u00e9 notes")).toBe(true);
    expect(finds("caf\u00e9", "Cafe notes")).toBe(true);
    expect(finds("cafe\u0301", "CAF\u00c9")).toBe(true);
    expect(finds("uber", "\u00dcber")).toBe(true);
  });
  it("finds right-to-left words, with or without their marks", () => {
    // Hebrew "shalom olam", the text pointed and the query not, and the other way round.
    expect(finds("\u05e2\u05d5\u05dc \u05e9\u05dc", "\u05e9\u05c1\u05b8\u05dc\u05d5\u05b9\u05dd \u05e2\u05d5\u05dc\u05dd")).toBe(true);
    expect(finds("\u05e9\u05c1\u05b8\u05dc", "\u05e9\u05dc\u05d5\u05dd")).toBe(true);
    // Arabic "kitab": harakat in the text only; hamza on alef typed without it.
    expect(finds("\u0643\u062a\u0627", "\u0643\u0650\u062a\u064e\u0627\u0628")).toBe(true);
    expect(finds("\u0627\u062d\u0645\u062f", "\u0623\u062d\u0645\u062f")).toBe(true);
    // Not the middle of a word.
    expect(finds("\u05dc\u05d5\u05dd", "\u05e9\u05dc\u05d5\u05dd")).toBe(false);
    // A direction mark that came with pasted text, and a mixed label asked for backwards.
    expect(finds("\u05e9\u05dc\u200f\u05d5\u05dd", "\u05e9\u05dc\u05d5\u05dd")).toBe(true);
    expect(finds("\u05e9\u05dc\u05d5\u05dd go", "Go to \u05e9\u05dc\u05d5\u05dd")).toBe(true);
  });
  it("keeps the vowel signs that are letters' own, as in Hindi", () => {
    expect(finds("\u0915\u0940", "\u0915\u093e")).toBe(false);
    expect(finds("\u0915\u0940", "\u0915\u0940")).toBe(true);
  });
  it("reads a hyphen, a dash and the Hebrew maqaf as a break between words", () => {
    expect(finds("right to left", "Right-to-left")).toBe(true);
    expect(finds("right-to-left", "Right to left")).toBe(true);
    expect(finds("left", "Right-to-left")).toBe(true);
    expect(finds("first last", "first--last")).toBe(true);
    expect(finds("\u05e1\u05e4\u05e8", "\u05d1\u05d9\u05ea\u05be\u05e1\u05e4\u05e8")).toBe(true);
  });
  it("treats straight, curly and missing apostrophes alike", () => {
    for (const query of ["writer's", "writer\u2019s", "writers", "writer"])
      for (const text of ["Writer's notes", "Writer\u2019s notes", "Writers notes"])
        expect(finds(query, text), `${query} in ${text}`).toBe(true);
    expect(finds("dont", "Don\u2019t save")).toBe(true);
    expect(finds("\u2018quoted\u2019", "Quoted text")).toBe(true);
  });
  it("finds the word after an elided article or a prefixed name", () => {
    expect(finds("ecole", "L\u2019\u00e9cole")).toBe(true);
    expect(finds("l'ecole", "L\u2019\u00e9cole")).toBe(true);
    expect(finds("brien", "O'Brien")).toBe(true);
    expect(finds("obrien", "O'Brien")).toBe(true);
  });
  it("treats the Hebrew geresh as an apostrophe", () => {
    expect(finds("\u05d2'\u05e7", "\u05d2\u05f3\u05e7")).toBe(true);
  });
  it("matches punctuated and numbered labels, and takes typed symbols as plain text", () => {
    for (const label of ["Print...", "A4", "Heading 1", "Go to ", "Edit alt text..."])
      expect(finds(label, label), label).toBe(true);
    for (const query of ["(", "[", "\\", "*", "a(b"])
      expect(() => matchTier(query, ["Bold"]), query).not.toThrow();
  });
});

describe("matchTier: the weak parts", () => {
  const help = "Sets the margins at full strength, the writer's own.";
  it("gives 2 for a hit only in a weak part", () => {
    expect(matchTier("margins", ["Ruler"], [help])).toBe(2);
    expect(matchTier("strength full", ["Ruler"], [help])).toBe(2);
    expect(matchTier("writers", ["Ruler"], [help])).toBe(2);
  });
  it("counts only whole words there", () => {
    expect(matchTier("marg", ["Ruler"], [help])).toBe(0);
    expect(matchTier("margin", ["Ruler"], [help])).toBe(0);
  });
  it("gives 1 when the strong parts already answer", () => {
    expect(matchTier("margins", ["Page margins"], [help])).toBe(1);
  });
  it("gives 2 when the typed words are shared between the two", () => {
    expect(matchTier("rul strength", ["Ruler"], [help])).toBe(2);
    expect(matchTier("rul absent", ["Ruler"], [help])).toBe(0);
  });
  it("gives 0 with no parts at all", () => {
    expect(matchTier("margin", [])).toBe(0);
    expect(matchTier("margin", [], [])).toBe(0);
  });
});

describe("foldWords", () => {
  it("lists the plain words of a text", () => {
    expect(foldWords("Caf\u00e9 -- Right-to-left, A4...")).toEqual(["cafe", "right", "to", "left", "a4"]);
    expect(foldWords("Writer\u2019s")).toEqual(["writers", "writer", "s"]);
  });
});

describe("wordsFor", () => {
  it("gives the everyday words for an id, and none for an id with no list", () => {
    expect(wordsFor("documentSetup")).toContain("double space");
    for (const id of ["no.such.action", "constructor", "toString", "__proto__"]) expect(wordsFor(id), id).toEqual([]);
  });
});
