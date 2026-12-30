import { afterEach, describe, expect, it, vi } from "vitest";
import { buildPageText, type PdfTextItem } from "./pageText";

afterEach(() => vi.unstubAllGlobals());

// pageText keeps one canvas context for the whole module, so every case shares this stand-in.
const measure = vi.fn((_text: string) => ({ width: 0 }));
const fakeContext = { font: "", measureText: (text: string) => measure(text) };
const stubCanvas = () => vi.stubGlobal("document", { createElement: () => ({ getContext: () => fakeContext }) });

const SIZE = { width: 600, height: 800 };

/** One text item; `y` is the baseline in PDF points (origin bottom left). */
function item(str: string, x: number, y: number, eol: boolean, width = str.length * 6): PdfTextItem {
  return { str, hasEOL: eol, transform: [12, 0, 0, 12, x, y], width, height: 12 };
}

const HYPHEN_ITEMS = [item("The govern-", 50, 700, true), item("ment of the colony was well-", 50, 686, true), item("known to all.", 50, 672, true)];

describe("buildPageText text", () => {
  it("joins a line-end hyphen in joined and keeps it in kept", () => {
    const page = buildPageText(0, HYPHEN_ITEMS, SIZE);
    expect(page.joined.text).toBe("The government of the colony was wellknown to all.");
    // A rule cannot tell "govern-ment" from "well-known", so kept drops only the line end.
    expect(page.kept.text).toBe("The govern-ment of the colony was well-known to all.");
    expect(page.text("joined")).toBe(page.joined);
    expect(page.text("kept")).toBe(page.kept);
  });
  it("holds two bytes for a letter's place, and one reading where both are the same", () => {
    const plain = buildPageText(0, [item("one-two ", 50, 700, false), item("three", 90, 700, true), item("four", 50, 686, true)], SIZE);
    expect(plain.kept).toBe(plain.joined);
    const broken = buildPageText(0, HYPHEN_ITEMS, SIZE);
    expect(broken.kept).not.toBe(broken.joined);
    for (const reading of [plain.joined, broken.joined, broken.kept]) expect(reading.map.BYTES_PER_ELEMENT).toBe(2);
  });
  it("places letters beyond the first 65,536 of a page", () => {
    const page = buildPageText(0, [item("word ".repeat(14000), 50, 700, true), item("the end", 50, 686, true)], SIZE);
    const at = page.joined.text.indexOf("the end");
    expect(page.joined.map[at]).toBe(70001);
    expect(page.rectsFor("joined", at, at + 7)).toEqual([[0.0833, 0.1275, 0.07, 0.015]]);
  });
  it("turns a line end that is not after a hyphen into one space in both", () => {
    const page = buildPageText(0, [item("one two", 50, 700, true), item("three", 50, 686, true)], SIZE);
    expect(page.joined.text).toBe("one two three");
    expect(page.kept.text).toBe("one two three");
  });
  it("keeps a hyphen before an uppercase letter or a digit in both", () => {
    const upper = buildPageText(0, [item("the Anglo-", 50, 700, true), item("Saxon age", 50, 686, true)], SIZE);
    expect(upper.joined.text).toBe("the Anglo- Saxon age");
    expect(upper.kept.text).toBe("the Anglo- Saxon age");
    const digit = buildPageText(0, [item("page 4-", 50, 700, true), item("5 and more", 50, 686, true)], SIZE);
    expect(digit.joined.text).toBe("page 4- 5 and more");
  });
  it("is empty when no item has text", () => {
    expect(buildPageText(2, [], SIZE).empty).toBe(true);
    expect(buildPageText(2, [item("", 0, 0, true), item("  ", 0, 0, false)], SIZE).empty).toBe(true);
    const page = buildPageText(2, HYPHEN_ITEMS, SIZE);
    expect(page.empty).toBe(false);
    expect(page.index).toBe(2);
    expect(page.width).toBe(600);
    expect(page.height).toBe(800);
  });
  it("points every normalised character back into the page's raw text", () => {
    const page = buildPageText(0, HYPHEN_ITEMS, SIZE);
    const raw = HYPHEN_ITEMS.map((i) => i.str + (i.hasEOL ? "\n" : "")).join("");
    for (const mapped of [page.joined, page.kept]) {
      expect(mapped.map.length).toBe(mapped.text.length + 1);
      expect(mapped.map[mapped.text.length]).toBe(raw.length);
      for (let i = 0; i < mapped.text.length; i++) {
        if (mapped.text[i] !== " ") expect(raw[mapped.map[i]]).toBe(mapped.text[i]);
      }
    }
  });
});

describe("rectsFor", () => {
  it("gives one rect for a phrase on one item", () => {
    const page = buildPageText(0, [item("hello brave world", 60, 700, true, 170)], SIZE);
    const start = page.joined.text.indexOf("brave");
    const rects = page.rectsFor("joined", start, start + 5);
    expect(rects).toHaveLength(1);
    const [x, y, w, h] = rects[0];
    expect(x).toBeCloseTo((60 + (170 * 6) / 17) / 600, 3);
    expect(w).toBeCloseTo((170 * 5) / 17 / 600, 3);
    expect(y).toBeCloseTo((800 - 712) / 800, 3);
    expect(h).toBeCloseTo(12 / 800, 3);
    for (const v of rects[0]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
  it("gives two rects for a phrase across two lines", () => {
    const page = buildPageText(0, [item("the quick brown", 50, 700, true), item("fox jumps over", 50, 686, true)], SIZE);
    const start = page.joined.text.indexOf("brown");
    const rects = page.rectsFor("joined", start, start + "brown fox".length);
    expect(rects).toHaveLength(2);
    expect(rects[1][1]).toBeGreaterThan(rects[0][1]);
  });
  it("uses measured font widths for the end of a range inside a PDF text item", () => {
    const line = "known resource of the committee and more words";
    measure.mockImplementation((text: string) => ({ width: text === line ? 100 : text === "known resource" ? 50 : 0 }));
    stubCanvas();
    const textItem = { ...item(line, 50, 700, true, 200), fontFamily: "TestFont" };
    const page = buildPageText(0, [textItem], SIZE);
    const start = page.joined.text.indexOf("known resource");
    const rect = page.rectsFor("joined", start, start + "known resource".length)[0];
    expect((rect[0] + rect[2]) * SIZE.width).toBeCloseTo(150, 1);
  });
  it("measures in the family the text layer uses: a generic keyword unquoted, a real name quoted", () => {
    measure.mockImplementation((text: string) => ({ width: text.length }));
    stubCanvas();
    const used: string[] = [];
    for (const fontFamily of ["sans-serif", "monospace", "Test Font"]) {
      const page = buildPageText(0, [{ ...item("alpha beta", 50, 700, true), fontFamily }], SIZE);
      page.rectsFor("joined", 0, 5);
      used.push(fakeContext.font);
    }
    expect(used).toEqual(["12px sans-serif", "12px monospace", '12px "Test Font"']);
  });
  it("joins the pieces of one line into one rect and rounds to four decimals", () => {
    const page = buildPageText(0, [item("alpha ", 50, 700, false), item("beta", 86, 700, true)], SIZE);
    const rects = page.rectsFor("joined", 0, page.joined.text.length);
    expect(rects).toHaveLength(1);
    for (const v of rects[0]) expect(Math.round(v * 10000) / 10000).toBe(v);
  });
  it("gives no rects for an empty range", () => {
    expect(buildPageText(0, HYPHEN_ITEMS, SIZE).rectsFor("joined", 3, 3)).toEqual([]);
  });
});

describe("convertRange", () => {
  it("maps a range found in kept to the same words in joined and back", () => {
    const page = buildPageText(0, HYPHEN_ITEMS, SIZE);
    const keptStart = page.kept.text.indexOf("well-known to");
    const keptEnd = keptStart + "well-known to".length;
    const [js, je] = page.convertRange("kept", keptStart, keptEnd, "joined");
    expect(page.joined.text.slice(js, je)).toBe("wellknown to");
    const [ks, ke] = page.convertRange("joined", js, je, "kept");
    expect(page.kept.text.slice(ks, ke)).toBe("well-known to");
  });
  it("leaves a range that is the same in both forms alone in meaning", () => {
    const page = buildPageText(0, HYPHEN_ITEMS, SIZE);
    const s = page.joined.text.indexOf("colony");
    const [ks, ke] = page.convertRange("joined", s, s + 6, "kept");
    expect(page.kept.text.slice(ks, ke)).toBe("colony");
  });
});
