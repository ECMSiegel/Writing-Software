import { describe, it, expect } from "vitest";
import {
  pageFooter, pageHeaderBand, pageLabel, pageLabelPosition, pageNumberingOf, pageNumberLabel, printedNumber, romanNumeral,
} from "./pageLabel";

const on = { pageNumbers: true };

describe("pageLabel", () => {
  it("numbers only: page index + 1", () => {
    expect(pageLabel(on, undefined, 0)).toBe("1");
    expect(pageLabel(on, undefined, 10)).toBe("11");
  });
  it("nothing when numbers are off and there is no text", () => {
    expect(pageLabel({ pageNumbers: false }, undefined, 3)).toBeNull();
    expect(pageLabel({ pageNumbers: false, pageHeaderText: "   " }, undefined, 3)).toBeNull();
  });
  it("text then number joined by one space", () => {
    expect(pageLabel({ ...on, pageHeaderText: "Siegel" }, undefined, 10)).toBe("Siegel 11");
    expect(pageLabel({ ...on, pageHeaderText: "  Siegel  " }, undefined, 0)).toBe("Siegel 1");
  });
  it("text with numbers off shows the text alone", () => {
    expect(pageLabel({ pageNumbers: false, pageHeaderText: "Siegel" }, undefined, 4)).toBe("Siegel");
  });
  it("different first page hides page one only", () => {
    const s = { ...on, pageHeaderText: "Siegel", pageFirstDifferent: true };
    expect(pageLabel(s, undefined, 0)).toBeNull();
    expect(pageLabel(s, undefined, 1)).toBe("Siegel 2");
  });
  it("Chicago: page one blank, page two is 1", () => {
    expect(pageLabel(on, "chicago", 0)).toBeNull();
    expect(pageLabel(on, "chicago", 1)).toBe("1");
    expect(pageLabel({ ...on, pageHeaderText: "Siegel" }, "chicago", 2)).toBe("Siegel 2");
  });
  it("Chicago with numbers off and no text draws nothing", () => {
    expect(pageLabel({ pageNumbers: false }, "chicago", 1)).toBeNull();
  });
});

describe("pageLabelPosition", () => {
  it("defaults to bottom-right", () => {
    expect(pageLabelPosition({})).toBe("bottom-right");
    expect(pageLabelPosition({ pageNumberPosition: "top-left" })).toBe("top-left");
  });
});

describe("MY51: footer text, page X of Y, roman numerals", () => {
  it("defaults to today's strings when no numbering is given", () => {
    expect(pageLabel(on, undefined, 4, { style: "n" })).toBe("5");
    expect(pageLabel(on, "chicago", 4, { style: "n", frontPages: 0 })).toBe("4");
  });
  it("page X of Y counts the last page's own number", () => {
    expect(pageLabel(on, undefined, 2, { style: "n-of-total", total: 12 })).toBe("page 3 of 12");
    expect(pageLabel(on, "chicago", 2, { style: "n-of-total", total: 12 })).toBe("page 2 of 11");
    expect(pageLabel({ ...on, pageHeaderText: "Siegel" }, undefined, 0, { style: "n-of-total", total: 3 })).toBe("Siegel page 1 of 3");
  });
  it("of needs a known total, else the plain number", () => {
    expect(pageLabel(on, undefined, 2, { style: "n-of-total" })).toBe("3");
  });
  it("front pages use roman numerals and the body restarts at 1", () => {
    const n = { style: "n" as const, frontPages: 3 };
    expect(pageLabel(on, undefined, 0, n)).toBe("i");
    expect(pageLabel(on, undefined, 2, n)).toBe("iii");
    expect(pageLabel(on, undefined, 3, n)).toBe("1");
    expect(pageLabel(on, undefined, 5, n)).toBe("3");
  });
  it("roman front matter shows no 'of'; the body's Y counts body pages only", () => {
    const n = { style: "n-of-total" as const, frontPages: 3, total: 10 };
    expect(pageLabel(on, undefined, 1, n)).toBe("ii");
    expect(pageLabel(on, undefined, 3, n)).toBe("page 1 of 7");
  });
  it("Chicago: the title page stays unnumbered but counts as i", () => {
    const n = { style: "n" as const, frontPages: 2 };
    expect(pageLabel(on, "chicago", 0, n)).toBeNull();
    expect(pageLabel(on, "chicago", 1, n)).toBe("ii");
    expect(pageLabel(on, "chicago", 2, n)).toBe("1");
  });
  it("roman numerals", () => {
    expect([1, 4, 9, 14, 40, 1994].map(romanNumeral)).toEqual(["i", "iv", "ix", "xiv", "xl", "mcmxciv"]);
    expect(romanNumeral(0)).toBe("0");
  });
  it("footer text: trimmed, none when empty, hidden on a different first page", () => {
    expect(pageFooter({}, undefined, 3, "  Draft  ")).toBe("Draft");
    expect(pageFooter({}, undefined, 3, "   ")).toBeNull();
    expect(pageFooter({ pageFirstDifferent: true }, undefined, 0, "Draft")).toBeNull();
    expect(pageFooter({}, "chicago", 0, "Draft")).toBeNull();
    expect(pageFooter({}, undefined, 0, "Draft")).toBe("Draft");
  });
  it("reads the three settings from documentSettings, bad values fall back to defaults", () => {
    expect(pageNumberingOf({})).toEqual({ footerText: "", style: "n", frontMatterEnd: "" });
    expect(
      pageNumberingOf({ documentSettings: { pageFooterText: "  Hi ", pageNumberStyle: "n-of-total", frontMatterEnd: "s2" } }),
    ).toEqual({ footerText: "Hi", style: "n-of-total", frontMatterEnd: "s2" });
    expect(
      pageNumberingOf({ documentSettings: { pageFooterText: 5, pageNumberStyle: "zz" } as never }),
    ).toEqual({ footerText: "", style: "n", frontMatterEnd: "" });
    expect(pageNumberingOf({ documentSettings: { pageFooterText: "x".repeat(90) } }).footerText).toHaveLength(60);
  });
});

describe("F7: header words go to the top, the number stays at its own place", () => {
  // position, numbers on, header text -> side of the words at the top, and whether the number is joined to them
  const table = [
    ["top-left", true, "Siegel", "left", true],
    ["top-center", true, "Siegel", "center", true],
    ["top-right", true, "Siegel", "right", true],
    ["bottom-left", true, "Siegel", "left", false],
    ["bottom-center", true, "Siegel", "left", false],
    ["bottom-right", true, "Siegel", "left", false],
    ["top-left", false, "Siegel", "left", false],
    ["top-center", false, "Siegel", "center", false],
    ["top-right", false, "Siegel", "right", false],
    ["bottom-left", false, "Siegel", "left", false],
    ["bottom-center", false, "Siegel", "left", false],
    ["bottom-right", false, "Siegel", "left", false],
    ["top-left", true, "", "left", true],
    ["top-center", true, "", "center", true],
    ["top-right", true, "", "right", true],
    ["bottom-left", true, "", "left", false],
    ["bottom-center", true, "", "left", false],
    ["bottom-right", true, "", "left", false],
    ["top-left", false, "", "left", false],
    ["top-center", false, "", "center", false],
    ["top-right", false, "", "right", false],
    ["bottom-left", false, "", "left", false],
    ["bottom-center", false, "", "left", false],
    ["bottom-right", false, "", "left", false],
  ] as const;

  it.each(table)("%s, numbers %s, text '%s'", (pageNumberPosition, pageNumbers, words, side, withNumber) => {
    const s = { pageNumbers, pageNumberPosition, pageHeaderText: words && `  ${words}  ` };
    expect(pageHeaderBand(s, undefined, 2)).toEqual({ text: words, side, withNumber });
    expect(pageNumberLabel(s, undefined, 2)).toBe(pageNumbers ? "3" : null);
  });

  it("no position is bottom right", () => {
    expect(pageHeaderBand({ pageNumbers: true, pageHeaderText: "Siegel" }, undefined, 0)).toEqual({
      text: "Siegel", side: "left", withNumber: false,
    });
  });
  it("a different first page hides the words and the number on page one only", () => {
    const s = { pageNumbers: true, pageHeaderText: "Siegel", pageFirstDifferent: true };
    expect(pageHeaderBand(s, undefined, 0)).toBeNull();
    expect(pageNumberLabel(s, undefined, 0)).toBeNull();
    expect(pageHeaderBand(s, undefined, 1)?.text).toBe("Siegel");
    expect(pageNumberLabel(s, undefined, 1)).toBe("2");
  });
  it("a template's title page hides both", () => {
    const s = { pageNumbers: true, pageHeaderText: "Siegel" };
    expect(pageHeaderBand(s, "chicago", 0)).toBeNull();
    expect(pageNumberLabel(s, "chicago", 0)).toBeNull();
    expect(pageNumberLabel(s, "chicago", 1)).toBe("1");
  });
  it("the number alone keeps page X of Y and roman front matter, without the words", () => {
    const s = { pageNumbers: true, pageHeaderText: "Siegel" };
    expect(pageNumberLabel(s, undefined, 2, { style: "n-of-total", total: 12 })).toBe("page 3 of 12");
    expect(pageNumberLabel(s, undefined, 1, { style: "n", frontPages: 3 })).toBe("ii");
  });
});

describe("printedNumber", () => {
  it("front pages are roman, the body starts again at 1", () => {
    expect([0, 1, 2, 3, 4].map((i) => printedNumber(on, undefined, i, 3))).toEqual(["i", "ii", "iii", "1", "2"]);
  });
  it("is null on a Chicago title page, also one among front pages", () => {
    expect(printedNumber(on, "chicago", 0, 0)).toBeNull();
    expect(printedNumber(on, "chicago", 1, 0)).toBe("1");
    expect(printedNumber(on, "chicago", 0, 2)).toBeNull();
    expect(printedNumber(on, "chicago", 1, 2)).toBe("ii");
  });
  it("is null on a different first page only", () => {
    const s = { ...on, pageFirstDifferent: true };
    expect(printedNumber(s, undefined, 0, 0)).toBeNull();
    expect(printedNumber(s, undefined, 1, 0)).toBe("2");
  });
  it("is null everywhere when page numbers are off", () => {
    expect([0, 1, 5].map((i) => printedNumber({ pageNumbers: false }, undefined, i, 2))).toEqual([null, null, null]);
  });
  it("is the number alone, without the header words", () => {
    expect(printedNumber({ ...on, pageHeaderText: "Siegel" } as typeof on, undefined, 1, 0)).toBe("2");
  });
  it("counts an unknown front-page count as none", () => {
    expect(printedNumber(on, undefined, 0, null)).toBe("1");
  });
});
