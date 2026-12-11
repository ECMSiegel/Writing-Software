import { describe, expect, it } from "vitest";
import { foldForMatch, normaliseText, tokenise } from "./normalise";

describe("normaliseText", () => {
  it("turns ligatures into letters", () => {
    expect(normaliseText("ﬁnal ﬂow").text).toBe("final flow");
  });
  it("turns curly, angle and prime quotes into straight ones", () => {
    expect(normaliseText("“hi” ‘a’ «b» ′ ″").text).toBe("\"hi\" 'a' \"b\" ' \"");
  });
  it("turns every dash form into a hyphen", () => {
    expect(normaliseText("a–b—c‒d−e―f‐g").text).toBe("a-b-c-d-e-f-g");
  });
  it("removes soft hyphens, zero-width characters and the byte order mark", () => {
    expect(normaliseText("a­b​c‍d﻿e⁠f").text).toBe("abcdef");
  });
  it("makes every kind of space one space and trims the ends", () => {
    expect(normaliseText("  a  b\t\tc \n d  ").text).toBe("a b c d");
  });
  it("keeps case", () => {
    expect(normaliseText("Hello WORLD").text).toBe("Hello WORLD");
  });
  it("keeps a map that points back into the input", () => {
    const inputs = ["ﬁnal  “x”", "  a­b  c ", "", "   ", "­​", "é café—x"];
    for (const input of inputs) {
      const { text, map } = normaliseText(input);
      expect(map.length).toBe(text.length + 1);
      expect(map[text.length]).toBe(input.length);
      for (let i = 1; i < map.length; i++) expect(map[i]).toBeGreaterThanOrEqual(map[i - 1]);
    }
    const m = normaliseText("ab  “c");
    expect(m.text).toBe("ab \"c");
    expect(m.map[3]).toBe(4);
  });
  it("matches a composed and a decomposed accent", () => {
    expect(normaliseText("é").text).toBe(normaliseText("é").text);
  });
});

describe("foldForMatch", () => {
  it("lower-cases", () => {
    expect(foldForMatch("Hello").text).toBe("hello");
  });
  it("ignores Hebrew points and Arabic marks", () => {
    expect(foldForMatch("שָׁלוֹם").text).toBe(foldForMatch("שלום").text);
    expect(foldForMatch("السَلام").text).toBe(foldForMatch("السلام").text);
  });
  it("gives the same string for the Arabic word and the swapped reading", () => {
    expect(foldForMatch("السلام").text).toBe(foldForMatch("السالم").text);
  });
  it("does not touch plain Latin beyond case", () => {
    expect(foldForMatch("Lamp ala la Alal").text).toBe("lamp ala la alal");
  });
  it("keeps a map that points into its input", () => {
    for (const input of ["Hello", "السلام X", "שָׁx", "", "a😀b", "𐐀X"]) {
      const { text, map } = foldForMatch(input);
      expect(map.length).toBe(text.length + 1);
      expect(map[text.length]).toBe(input.length);
      for (let i = 1; i < map.length; i++) expect(map[i]).toBeGreaterThanOrEqual(map[i - 1]);
    }
  });
});

describe("tokenise", () => {
  it("finds words with inner apostrophes and hyphens", () => {
    const input = "It's well-known, isn't it?";
    const words = tokenise(input);
    expect(words.map((w) => w.word)).toEqual(["it's", "well-known", "isn't", "it"]);
    for (const w of words) expect(input.slice(w.start, w.end).toLowerCase()).toBe(w.word);
  });
  it("keeps digits and drops stray punctuation", () => {
    expect(tokenise("-- 3.5 'x' --").map((w) => w.word)).toEqual(["3", "5", "x"]);
  });
});
