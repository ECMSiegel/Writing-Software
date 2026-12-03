import { describe, it, expect } from "vitest";
import { pageFooter, pageLabel, pageLabelPosition, pageNumberingOf, romanNumeral } from "./pageLabel";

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
