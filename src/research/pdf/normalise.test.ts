import { describe, expect, it, vi } from "vitest";
import { foldedPlaces, foldedText, foldForMatch, normaliseText, tokenise } from "./normalise";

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

describe("normaliseText on letters that need nothing", () => {
  it("takes such a letter as it is, and one with a mark after it together with the mark", () => {
    const { text, map } = normaliseText(" \ta\n b\u0301e\u0301 \u0301x\u001c ");
    expect(text).toBe("a b\u0301\u00e9 \u0301x\u001c");
    expect(map).toEqual([2, 3, 5, 6, 7, 9, 10, 11, 12, 14]);
  });
  it("works the rules out for a letter once, not each time it stands on the page", () => {
    const work = vi.spyOn(String.prototype, "normalize");
    normaliseText("Nobody on the quiet river saw the caf\u00e9 or its \u201csign\u201d.".repeat(50));
    const calls = work.mock.calls.length;
    work.mockRestore();
    expect(calls).toBeLessThan(150); // the two quotes each time, and each different letter once; letter by letter it is over 2,500
  });
});

describe("foldedText and foldedPlaces", () => {
  it("say the same as foldForMatch for every letter there is, alone and between others", () => {
    const wrong: string[] = [];
    const check = (text: string) => {
      const slow = foldForMatch(text);
      const places = foldedPlaces(text) ?? slow.map.map((_, i) => i);
      if (foldedText(text) !== slow.text || places.join() !== slow.map.join()) wrong.push(text);
    };
    for (let code = 0; code < 0x20000; code++) {
      const ch = code < 0x10000 ? String.fromCharCode(code) : String.fromCodePoint(code);
      check(`A${ch}`);
      check(`${ch}B \u0644${ch}\u0627`);
    }
    for (const text of ["", "\u039f\u0394\u039f\u03a3 \u039f\u03a3", "\u0644\u0644\u0627\u0644\u0627", "\u0130stanbul \u0130", "\ud83d\u05b8\ude00", "\ud801\u05b8\udc00"]) check(text);
    expect(wrong).toEqual([]);
  });
  it("needs no map for plain text", () => {
    expect(foldedPlaces("The Quiet River, \u0633\u0644\u0627\u0645 \u05e9\u05dc\u05d5\u05dd \u039f\u0394\u039f\u03a3 \u00c9")).toBeNull();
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
