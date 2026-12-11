import { describe, expect, it } from "vitest";
import type { Source } from "../types";
import { citationParts } from "../citations";
import { loadFixtures, renderMarked } from "./fixtures/load";
import { editionText } from "./book";

describe("book fixtures (F01, F05-F14) -- unverified Chicago text", () => {
  for (const fixture of loadFixtures("book")) {
    for (const c of fixture.cases) {
      it(`${fixture.id} locator "${c.locator}"`, () => {
        const source = fixture.source as unknown as Source;
        expect({
          full: renderMarked(citationParts(source, "full", c.locator)),
          short: renderMarked(citationParts(source, "short", c.locator)),
          bibliography: renderMarked(citationParts(source, "bibliography", c.locator)),
        }).toEqual({ full: c.full, short: c.short, bibliography: c.bibliography });
      });
    }
  }
});

describe("editionText", () => {
  it.each([
    ["1", "1st ed."],
    ["2", "2nd ed."],
    ["3", "3rd ed."],
    ["4", "4th ed."],
    ["11", "11th ed."],
    ["12", "12th ed."],
    ["13", "13th ed."],
    ["21", "21st ed."],
    ["22", "22nd ed."],
    ["112", "112th ed."],
    ["Revised ed.", "Revised ed."],
    ["Second edition", "Second edition"],
    ["Revised", "Revised ed."],
  ])("%s prints as %s", (typed, printed) => expect(editionText(typed)).toBe(printed));
});
