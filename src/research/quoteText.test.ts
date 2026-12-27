import { describe, expect, it } from "vitest";
import { cleanPastedQuote, isBlockQuote, pasteIntoQuote } from "./quoteText";

describe("captured quote text", () => {
  it("joins hyphenated line breaks from PDF copy", () => expect(cleanPastedQuote("evi-\ndence across\nlines")).toBe("evidence across lines"));
  it("strips one pair of surrounding quotation marks only", () => {
    expect(cleanPastedQuote("  “A quoted line.”  ")).toBe("A quoted line.");
    expect(cleanPastedQuote("‘It’s the boys' own.’")).toBe("It’s the boys' own.");
    expect(cleanPastedQuote("'Don't stop'")).toBe("Don't stop");
  });
  it("keeps the first and last marks when they belong to two different quoted phrases", () => {
    for (const two of ['"One" and "two"', "“Freedom” is not “license”", "‘yes’ or ‘no’", "'yes' or 'no'", '"One"/"two"', '"One","two"', '"One," he said, "two"', '"Wait..."and "go"']) expect(cleanPastedQuote(two)).toBe(two);
  });
  it("strips the pair around one passage that holds other marks of its kind", () => {
    for (const one of ["The workers’ struggle continues.", "rock ’n’ roll", "the ’90s were loud", "the ‘90s were loud", "She said ‘no’ to me."]) expect(cleanPastedQuote(`‘${one}’`)).toBe(one);
    for (const one of ["The workers' struggle continues.", "rock 'n' roll", "She said 'no' to me."]) expect(cleanPastedQuote(`'${one}'`)).toBe(one);
    for (const one of [`He is 6'2" tall`, `He said "no" to me.`, `a 12" and a 7" single`, `a 12"/7" single`, `He said "no","never" to me.`]) expect(cleanPastedQuote(`"${one}"`)).toBe(one);
    expect(cleanPastedQuote("“He said “no” to me.”")).toBe("He said “no” to me.");
  });
  it("treats 100 words as a block quotation and 99 as inline", () => {
    expect(isBlockQuote(Array(100).fill("word").join(" "))).toBe(true);
    expect(isBlockQuote(Array(99).fill("word").join(" "))).toBe(false);
  });
  it("replaces the selected text with cleaned pasted text", () => {
    expect(pasteIntoQuote("before selected after", 7, 15, "evi-\ndence")).toEqual({
      text: "before evidence after",
      caret: 15,
    });
  });
  it("keeps the selected text when the paste holds no words, as a picture does", () => {
    expect(pasteIntoQuote("before selected after", 7, 15, " \n")).toEqual({ text: "before selected after", caret: 15 });
  });
});
