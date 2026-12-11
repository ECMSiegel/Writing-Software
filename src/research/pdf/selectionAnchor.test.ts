import { describe, expect, it } from "vitest";
import { buildPageText, type PdfTextItem } from "./pageText";
import { chooseOccurrence } from "./selectionAnchor";

const SIZE = { width: 600, height: 800 };

/** One text item; `y` is the baseline in PDF points (origin bottom left). */
function item(str: string, x: number, y: number, eol: boolean): PdfTextItem {
  return { str, hasEOL: eol, transform: [12, 0, 0, 12, x, y], width: str.length * 6, height: 12 };
}

const PHRASE = "interpretation of historical documents";

describe("chooseOccurrence", () => {
  it("finds the one occurrence", () => {
    const page = buildPageText(0, [item(`A close ${PHRASE} helps.`, 60, 700, true)], SIZE);
    const found = chooseOccurrence(page, PHRASE, null);
    expect(found).not.toBeNull();
    expect(found!.variant).toBe("joined");
    expect(page.joined.text.slice(found!.start, found!.end)).toBe(PHRASE);
  });

  it("picks the copy nearest the hint when there are two", () => {
    const page = buildPageText(0, [item(`First ${PHRASE} here.`, 60, 700, true), item(`Later ${PHRASE} again.`, 60, 300, true)], SIZE);
    const second = chooseOccurrence(page, PHRASE, { x: 0.2, y: 0.6 });
    const first = chooseOccurrence(page, PHRASE, { x: 0.2, y: 0.1 });
    expect(second!.start).toBeGreaterThan(first!.start);
    expect(page.joined.text.slice(second!.start, second!.end)).toBe(PHRASE);
    // No hint: the first copy.
    expect(chooseOccurrence(page, PHRASE, null)!.start).toBe(first!.start);
  });

  it("finds a selection with curly quotes and a line-end hyphen", () => {
    const page = buildPageText(0, [item("He said \"the interpre-", 60, 700, true), item("tation of it\" was odd.", 60, 686, true)], SIZE);
    const found = chooseOccurrence(page, "“the interpre-\ntation of it”", null);
    expect(found).not.toBeNull();
    expect(page.text(found!.variant).text.slice(found!.start, found!.end)).toBe("\"the interpretation of it\"");
  });

  it("finds a hyphenated word that sits only in the kept form", () => {
    const page = buildPageText(0, [item("It was well-", 60, 700, true), item("known to all.", 60, 686, true)], SIZE);
    const found = chooseOccurrence(page, "well-\nknown", null);
    expect(found).not.toBeNull();
    expect(page.text(found!.variant).text.slice(found!.start, found!.end)).toMatch(/^well-?known$/);
  });

  it("returns null for text that is not on the page, and for an empty string", () => {
    const page = buildPageText(0, [item("Nothing to see here.", 60, 700, true)], SIZE);
    expect(chooseOccurrence(page, "absent words", null)).toBeNull();
    expect(chooseOccurrence(page, "", null)).toBeNull();
    expect(chooseOccurrence(page, "   \n ", null)).toBeNull();
  });
});
