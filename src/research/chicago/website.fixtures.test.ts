import { describe, expect, it } from "vitest";
import type { Source } from "../types";
import { citationParts } from "../citations";
import { loadFixtures, renderMarked } from "./fixtures/load";

describe("website fixtures (F26-F28) -- unverified Chicago text", () => {
  for (const fixture of loadFixtures("website")) {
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

describe("a website date typed as year and month", () => {
  it("is written out, as the date of access is", () => {
    const source: Source = { id: "w", kind: "website", title: "Page", authors: ["Ann Lee"], website: "Site", year: "2025-05", accessed: "2025-06" };
    expect(renderMarked(citationParts(source, "full"))).toBe("Ann Lee, “Page,” Site, May 2025.");
    expect(renderMarked(citationParts({ ...source, year: undefined }, "full"))).toBe("Ann Lee, “Page,” Site, accessed June 2025.");
  });
});
