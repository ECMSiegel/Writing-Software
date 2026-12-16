import { describe, expect, it } from "vitest";
import { splitMatches } from "./searchMarks";

const joined = (pieces: { text: string }[]) => pieces.map((p) => p.text).join("");

describe("splitMatches", () => {
  it("cuts the text around one match", () => {
    expect(splitMatches("The lantern was lit", "lantern")).toEqual([
      { text: "The ", hit: false },
      { text: "lantern", hit: true },
      { text: " was lit", hit: false },
    ]);
  });

  it("marks part of a word", () => {
    expect(splitMatches("a lantern", "lant")).toEqual([
      { text: "a ", hit: false },
      { text: "lant", hit: true },
      { text: "ern", hit: false },
    ]);
  });

  it("marks a phrase only where the words sit together", () => {
    const pieces = splitMatches("red and door, then the red door", "red door");
    expect(pieces.filter((p) => p.hit)).toEqual([{ text: "red door", hit: true }]);
    expect(joined(pieces)).toBe("red and door, then the red door");
  });

  it("marks every match", () => {
    const pieces = splitMatches("ab ab ab", "ab");
    expect(pieces.filter((p) => p.hit)).toHaveLength(3);
    expect(joined(pieces)).toBe("ab ab ab");
  });

  it("ignores case and keeps the original letters", () => {
    expect(splitMatches("The LANTERN was lit", "lantern")[1]).toEqual({ text: "LANTERN", hit: true });
    expect(splitMatches("The lantern was lit", "LANTERN")[1]).toEqual({ text: "lantern", hit: true });
  });

  it("keeps original offsets when lower-casing makes a character longer", () => {
    const text = "İ lantern";
    const pieces = splitMatches(text, "lantern");
    expect(pieces).toEqual([
      { text: "İ ", hit: false },
      { text: "lantern", hit: true },
    ]);
    expect(joined(pieces)).toBe(text);
  });

  it("returns one unmarked piece when the query is longer than the text or empty", () => {
    expect(splitMatches("short", "a much longer query")).toEqual([{ text: "short", hit: false }]);
    expect(splitMatches("short", "")).toEqual([{ text: "short", hit: false }]);
    expect(splitMatches("short", "   ")).toEqual([{ text: "short", hit: false }]);
  });

  it("uses the trimmed query", () => {
    expect(splitMatches("a lantern", "  lantern ")[1]).toEqual({ text: "lantern", hit: true });
  });

  it("matches regular-expression characters literally", () => {
    expect(splitMatches("axb a.b", "a.b").filter((p) => p.hit)).toEqual([{ text: "a.b", hit: true }]);
    expect(splitMatches("f(x)", "(")).toEqual([
      { text: "f", hit: false },
      { text: "(", hit: true },
      { text: "x)", hit: false },
    ]);
  });
});
