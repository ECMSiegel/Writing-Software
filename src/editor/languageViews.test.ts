import { describe, expect, it } from "vitest";
import { repeatedPhrases, sentenceSpans, wordFrequency } from "./languageViews";

const sentenceWords = (text: string) => sentenceSpans(text).map((span) => span.words);

describe("wordFrequency", () => {
  it("counts words, folds case, drops stop words, sorts by count then alphabet", () => {
    const out = wordFrequency("The Moon and the moon. A star, a STAR, a star! Night.", []);
    expect(out).toEqual([
      { word: "star", count: 3 },
      { word: "moon", count: 2 },
      { word: "night", count: 1 },
    ]);
  });
  it("treats curly and straight apostrophes as one, and keeps hyphenated words whole", () => {
    const out = wordFrequency("Ma’am panic. Ma'am stop. A well-known fact, well-known.", []);
    expect(out.find((e) => e.word === "ma'am")?.count).toBe(2);
    expect(out.find((e) => e.word === "well-known")?.count).toBe(2);
  });
  it("leaves out pure numbers but keeps words with letters and digits", () => {
    const out = wordFrequency("In 1999 1999 1999 the b2b model", []);
    expect(out.map((e) => e.word)).toEqual(["b2b", "model"]);
  });
  it("folds case and counts non-English letters", () => {
    const out = wordFrequency("Éclair éclair ÉCLAIR straße Straße", []);
    expect(out).toEqual([{ word: "éclair", count: 3 }, { word: "straße", count: 2 }]);
  });
  it("applies the ignore list, case-insensitively, single words only", () => {
    const out = wordFrequency("Harbor harbor lantern lantern lantern", ["HARBOR", "two words"]);
    expect(out).toEqual([{ word: "lantern", count: 3 }]);
  });
  it("returns the top 30 only, and nothing for empty text", () => {
    const text = Array.from({ length: 40 }, (_, i) => `word${String.fromCharCode(97 + (i % 26))}${i >= 26 ? "x" : ""}`).join(" ");
    expect(wordFrequency(text, [])).toHaveLength(30);
    expect(wordFrequency("", [])).toEqual([]);
    expect(wordFrequency("   \n  ", [])).toEqual([]);
  });
});

describe("repeatedPhrases", () => {
  it("finds two to four word phrases used three or more times", () => {
    const text = "She walked home. She walked home again. Then she walked home late.";
    const out = repeatedPhrases(text);
    expect(out).toEqual([{ phrase: "she walked home", count: 3 }]);
  });
  it("does not count a phrase used only twice", () => {
    expect(repeatedPhrases("blue lantern glow. blue lantern glow.")).toEqual([]);
  });
  it("does not run across sentence ends", () => {
    expect(repeatedPhrases("Go north. East wind. Go north. East wind. Go north. East wind.")).toEqual([
      { phrase: "east wind", count: 3 },
      { phrase: "go north", count: 3 },
    ]);
  });
  it("skips phrases made only of stop words", () => {
    expect(repeatedPhrases("of the. of the. of the. in the or. in the or. in the or.")).toEqual([]);
  });
  it("is case-insensitive and empty for empty text", () => {
    expect(repeatedPhrases("Red Door. red door! RED DOOR?")).toEqual([{ phrase: "red door", count: 3 }]);
    expect(repeatedPhrases("")).toEqual([]);
  });
});

describe("words per sentence", () => {
  it("returns the word count of each sentence", () => {
    expect(sentenceWords("One two three. Four five! Six?")).toEqual([3, 2, 1]);
  });
  it("splits at line breaks and ignores empty text", () => {
    expect(sentenceWords("Alpha beta\nGamma")).toEqual([2, 1]);
    expect(sentenceWords("")).toEqual([]);
    expect(sentenceWords("...  !!")).toEqual([]);
  });
  it("does not split at decimals, initials or common abbreviations", () => {
    expect(sentenceWords("It cost 3.5 dollars. Mr. Smith left.")).toEqual([4, 3]);
  });
  it("ends a sentence at the word no, and at a word or date that only ends like an abbreviation", () => {
    expect(sentenceWords("She said no. He left.")).toEqual([3, 2]);
    expect(sentenceWords("The answer is no. The end.")).toEqual([4, 2]);
    expect(sentenceWords("See No. 5 today. Gone.")).toEqual([4, 1]);
    expect(sentenceWords("Symphony No. IX was played. Gone.")).toEqual([5, 1]);
    expect(sentenceWords("She said no. Cécile left.")).toEqual([3, 2]);
    expect(sentenceWords("I can't. It’s the 1990s. Gone.")).toEqual([2, 3, 1]);
    // An initial after an apostrophe is still an initial.
    expect(sentenceWords("O'B. Smith came. D’A. Jones left. Yes, I'd. Gone.")).toEqual([3, 3, 2, 1]);
  });
  it("keeps closing quotes with their sentence", () => {
    expect(sentenceWords("He said \"go home.\" She went.")).toEqual([4, 2]);
  });
});

describe("sentenceSpans", () => {
  it("gives text offsets that slice back to each sentence", () => {
    const text = "One two. Three four five.\nSix";
    const spans = sentenceSpans(text);
    expect(spans.map((s) => text.slice(s.from, s.to))).toEqual(["One two.", "Three four five.", "Six"]);
    expect(spans.map((s) => s.words)).toEqual([2, 3, 1]);
  });
});

describe("repair: marker, ignore list and size", () => {
  it("ends a sentence after a footnote marker (one object character)", () => {
    const text = "Alpha beta gamma.￼ Delta epsilon. Zeta eta theta.";
    expect(sentenceSpans(text).map((s) => text.slice(s.from, s.to))).toEqual(["Alpha beta gamma.￼", "Delta epsilon.", "Zeta eta theta."]);
  });
  it("repeatedPhrases honours the ignore list", () => {
    const text = "Red door. Red door! Red door?";
    expect(repeatedPhrases(text, ["door"])).toEqual([]);
    expect(repeatedPhrases(text, [])).toEqual([{ phrase: "red door", count: 3 }]);
  });
  it("drops a shorter phrase only inside a longer one with the same count", () => {
    const out = repeatedPhrases("Dark red door. Dark red door! Dark red door? Red door.");
    expect(out.find((e) => e.phrase === "dark red")).toBeUndefined();
    expect(out.find((e) => e.phrase === "dark red door")?.count).toBe(3);
    expect(out.find((e) => e.phrase === "red door")?.count).toBe(4);
  });
  it("handles 50,000 words of mixed text in under a second", () => {
    const chunk = "The lantern burned low, Mr. Smith said. It cost 3.5 dollars! Was it e.g. enough? A very long sentence follows here with many words. ";
    const text = chunk.repeat(Math.ceil(50000 / 24));
    const t0 = performance.now();
    sentenceSpans(text);
    wordFrequency(text, []);
    repeatedPhrases(text);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});
