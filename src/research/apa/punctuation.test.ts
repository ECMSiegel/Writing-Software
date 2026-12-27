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
  it.each(["why?", 'no!"', "why?”"])("%j: unchanged, one space added", (before) => {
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
  it.each(["said.", 'said."'])(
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

describe("the full stop of an abbreviation or an ellipsis", () => {
  it.each(["He lives in the U.S.", "birds, trees, etc.", "Smith et al.", "beasts, e.g.", "She has a Ph.D.", "sold to Acme Inc.", "and so on...", "wait . . .", 'born in the U.S."', "in the 2nd ed.", "Okafor and Reyes, eds.", "see p.", "see pp.", "the third vol."])(
    "%j: stays where it is, in an export and when a citation is put in",
    (before) => {
      expect(swapForCitation(before, false)).toEqual({ before: before + " ", after: "" });
      expect(insertBeforePunctuation(before)).toBe(0);
    },
  );
  it.each(["cf.", "Cf.", "see fig.", "shown in Fig.", "ca.", "approx.", "ibid.", "see ch.", "viz.", "on 5 Jan.", "since Mar.", "in Apr.", "in Jul.", "in Sep.", "the Gov."])("%j: a common abbreviation keeps its stop too", (before) => {
    expect(swapForCitation(before, false)).toEqual({ before: before + " ", after: "" });
    expect(insertBeforePunctuation(before)).toBe(0);
  });
  it.each([["so on….", "so on… "], ["so on....", "so on... "], ["so on. . . .", "so on. . . "], ["“so on….”", "“so on…” "]])("%j: the stop after a complete ellipsis is the sentence's and moves", (before, expected) => {
    expect(swapForCitation(before, false, true)).toEqual({ before: expected, after: "." });
  });
  it("reads an abbreviation back across formatting: what stands before the last run counts", () => {
    expect(swapForCitation(".", false, true, "Smith et al")).toEqual({ before: ". ", after: "." });
    expect(swapForCitation("”", false, true, "“Smith et al.")).toEqual({ before: "” ", after: "." });
    expect(swapForCitation(".", false, true, "He left")).toEqual({ before: " ", after: "." });
  });
  it.each(["He said no.", "in World War I.", "She took vitamin C.", "He met Ed.", "He met Jan.", "He ate a fig.", "She is trans.", "the value of p.", "patients with MS.", "within 200 ms.", "scanned with OCT.", "in Fresno, CA."])("%j: ends the sentence, so it still moves", (before) => {
    expect(swapForCitation(before, false).after).toBe(".");
    expect(insertBeforePunctuation(before)).toBe(1);
  });
});
