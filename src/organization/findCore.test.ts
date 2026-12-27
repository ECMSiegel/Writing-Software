import { describe, expect, it } from "vitest";
import { LEAF, findTextRanges } from "./findCore";

const off = { caseSensitive: false, wholeWord: false };

describe("findTextRanges", () => {
  it("finds the plain-I word beside a dotted capital I", () => {
    expect(findTextRanges("İstanbul and Istanbul", "istanbul", off)).toEqual([[13, 21]]);
  });
  it("whole word follows the bar's rule for a punctuation-edged query", () => {
    expect(findTextRanges("a-foo b", "-foo", { caseSensitive: false, wholeWord: true })).toEqual([[1, 5]]);
  });
  it("whole word skips a word inside another word", () => {
    expect(findTextRanges("concat cat", "cat", { caseSensitive: false, wholeWord: true })).toEqual([[7, 10]]);
  });
  it("whole word: a vowel sign or an accent of its own belongs to the word, and so does a letter of two units", () => {
    const whole = { caseSensitive: false, wholeWord: true };
    expect(findTextRanges("कल कला", "कल", whole)).toEqual([[0, 2]]);
    expect(findTextRanges("cafe cafe\u0301", "cafe", whole)).toEqual([[0, 4]]);
    expect(findTextRanges("𐐀abc abc abc𐐀", "abc", whole)).toEqual([[6, 9]]);
    expect(findTextRanges("(कला) 😀abc", "कला", whole)).toEqual([[1, 4]]);
    expect(findTextRanges("😀abc", "abc", whole)).toEqual([[2, 5]]);
    expect(findTextRanges("❤️love ☕️love", "love", whole)).toEqual([[2, 6], [9, 13]]); // the mark that colours an emoji is no letter
    expect(findTextRanges("1️⃣ one", "1", whole)).toEqual([[0, 1]]);
  });
  it("finds nothing for a query that holds the leaf marker, or an empty one", () => {
    expect(findTextRanges(`a${LEAF}b`, `a${LEAF}b`, off)).toEqual([]);
    expect(findTextRanges("abc", "", off)).toEqual([]);
  });
  it("case on and off behave as before for ASCII, and matches do not overlap", () => {
    expect(findTextRanges("Cat cat CAT", "cat", off)).toEqual([[0, 3], [4, 7], [8, 11]]);
    expect(findTextRanges("Cat cat CAT", "cat", { caseSensitive: true, wholeWord: false })).toEqual([[4, 7]]);
    expect(findTextRanges("aaaa", "aa", off)).toEqual([[0, 2], [2, 4]]);
  });
  it("treats regex characters in the query as plain text", () => {
    expect(findTextRanges("a.b axb", "a.b", off)).toEqual([[0, 3]]);
  });
});
