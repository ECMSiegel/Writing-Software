import { describe, expect, it } from "vitest";
import type { Source } from "../types";
import { citationParts } from "../citations";
import { loadFixtures, renderMarked } from "./fixtures/load";

describe("thesis fixtures (F29-F31) -- unverified Chicago text", () => {
  for (const fixture of loadFixtures("thesis")) {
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

// Reviewer-added plain cases (not fixture data, unverified): abbreviated degree names keep their capitals in the note.
describe("thesis genre capitals in the note", () => {
  const thesis = (genre: string) =>
    ({ id: "g", kind: "thesis", title: "Tides", authors: [], creators: [{ role: "author", given: "Ana", family: "Ruiz" }], genre, institution: "Lakeside University", year: "2020" }) as unknown as Source;
  for (const genre of ["MA thesis", "M.A. thesis", "DPhil thesis"])
    it(`"${genre}" prints as typed in the full note`, () => {
      expect(renderMarked(citationParts(thesis(genre), "full", ""))).toContain(`(${genre}, Lakeside University, 2020)`);
    });
  it('"Doctoral dissertation" is lower-cased in the note and kept in the bibliography', () => {
    expect(renderMarked(citationParts(thesis("Doctoral dissertation"), "full", ""))).toContain("(doctoral dissertation, Lakeside");
    expect(renderMarked(citationParts(thesis("Doctoral dissertation"), "bibliography", ""))).toContain(" Doctoral dissertation, Lakeside");
  });
});
