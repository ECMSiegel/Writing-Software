import { describe, expect, it } from "vitest";
import { insertBeforePunctuation, swapForCitation } from "./punctuation";

describe("swapForCitation (Design D7), outside a block quote", () => {
  it.each([
    ["said.", "said ", "."],
    ["said,", "said ", ","],
    ["said;", "said ", ";"],
    ["said:", "said ", ":"],
    ["said.  ", "said ", "."],
  ])("%j: the mark moves after the citation", (before, expected, after) => {
    expect(swapForCitation(before, false)).toEqual({ before: expected, after });
  });
  it.each([
    ['said."', 'said" ', "."],
    ["said.”", "said” ", "."],
    ['said,"', 'said" ', ","],
    ["said,”", "said” ", ","],
  ])("%j: the quotation mark stays, the mark moves after the citation", (before, expected, after) => {
    expect(swapForCitation(before, false)).toEqual({ before: expected, after });
  });
  it.each(["why?", "no!", 'why?"', 'no!"', "why?”", "no!”"])("%j: unchanged, one space added", (before) => {
    expect(swapForCitation(before, false)).toEqual({ before: before + " ", after: "" });
  });
  it("anything else gets one space unless it ends in a space or an opening bracket", () => {
    expect(swapForCitation("said", false)).toEqual({ before: "said ", after: "" });
    expect(swapForCitation("said ", false)).toEqual({ before: "said ", after: "" });
    expect(swapForCitation("see (", false)).toEqual({ before: "see (", after: "" });
    expect(swapForCitation("", false)).toEqual({ before: "", after: "" });
  });
});

describe("swapForCitation, inside a block quote", () => {
  it.each(["said.", "said,", "said;", "said:", 'said."', "said.”", 'said,"', "why?", "no!", 'why?"'])(
    "%j: unchanged, one space added",
    (before) => {
      expect(swapForCitation(before, true)).toEqual({ before: before + " ", after: "" });
    },
  );
  it("no second space when there already is one", () => {
    expect(swapForCitation("said. ", true)).toEqual({ before: "said. ", after: "" });
    expect(swapForCitation("said", true)).toEqual({ before: "said ", after: "" });
  });
});

describe("insertBeforePunctuation", () => {
  it("is 1 right after . , ; :", () => {
    expect(insertBeforePunctuation("said.")).toBe(1);
    expect(insertBeforePunctuation("said,")).toBe(1);
    expect(insertBeforePunctuation("said;")).toBe(1);
    expect(insertBeforePunctuation("said:")).toBe(1);
  });
  it("is 0 elsewhere", () => {
    expect(insertBeforePunctuation("said")).toBe(0);
    expect(insertBeforePunctuation('said."')).toBe(0);
    expect(insertBeforePunctuation("said. ")).toBe(0);
    expect(insertBeforePunctuation("why?")).toBe(0);
    expect(insertBeforePunctuation("")).toBe(0);
  });
});
