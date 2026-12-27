import { describe, expect, it } from "vitest";
import type { Source } from "../types";
import { citationParts } from "../citations";
import { loadFixtures, renderMarked } from "./fixtures/load";

describe("other fixtures (F50, F51) -- unverified Chicago text", () => {
  for (const fixture of loadFixtures("other")) {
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

describe("an other source's type of work in a full note", () => {
  const note = (genre: string) => renderMarked(citationParts({ id: "o", kind: "other", title: "Budget", authors: ["Ann Lee"], genre, year: "1969" }, "full"));
  it.each([["NASA memo", "NASA memo"], ["PhD application", "PhD application"], ["Dr. King speech", "Dr. King speech"], ["C. S. Lewis letter", "C. S. Lewis letter"], ["Senate report", "senate report"], ["Manuscript, unfinished", "manuscript, unfinished"]])("%j prints as %j", (genre, printed) => {
    expect(note(genre)).toBe(`Ann Lee, “Budget,” ${printed}, 1969.`);
  });
});
