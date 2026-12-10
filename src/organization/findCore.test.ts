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
