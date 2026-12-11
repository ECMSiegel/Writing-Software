import { describe, expect, it } from "vitest";
import type { Source } from "../types";
import { citationParts, formatCitation } from "../citations";
import { loadFixtures, renderMarked } from "./fixtures/load";

describe("newspaper fixtures (F38-F41) -- unverified Chicago text", () => {
  for (const fixture of loadFixtures("newspaper")) {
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

// CH invented, unverified: no fixture covers the section, so these two cases pin where it goes.
describe("newspaper section (CH invented, unverified)", () => {
  const base = {
    id: "np-section",
    kind: "newspaper",
    title: "A New Ferry Line",
    authors: [],
    creators: [{ role: "author", given: "Maya", family: "Rao" }],
    container: "Harbor Daily",
    publishedDate: "2025-05-06",
    section: "Metro",
  } as unknown as Source;
  it("prints the section after the date in the note, before the locator", () => {
    expect(formatCitation(base, "full", "21")).toBe("Maya Rao, “A New Ferry Line,” Harbor Daily, May 6, 2025, Metro, 21.");
  });
  it("prints the section after the date in the bibliography", () => {
    expect(formatCitation(base, "bibliography")).toBe("Rao, Maya. “A New Ferry Line.” Harbor Daily, May 6, 2025, Metro.");
  });
});
