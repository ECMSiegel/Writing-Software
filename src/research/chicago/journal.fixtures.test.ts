import { describe, expect, it } from "vitest";
import type { Source } from "../types";
import { citationParts } from "../citations";
import { pageRange } from "./journal";
import { loadFixtures, renderMarked } from "./fixtures/load";
describe("journal fixtures (F21-F25) -- unverified Chicago text", () => {
  const fixtures = [...loadFixtures("journal"), ...loadFixtures("names").filter((f) => f.id === "F23")];
  for (const fixture of fixtures) {
    for (const c of fixture.cases) {
      it(`${fixture.id} locator "${c.locator}"`, () => {
        const source = fixture.source as unknown as Source;
        const got = {
          full: renderMarked(citationParts(source, "full", c.locator)),
          short: renderMarked(citationParts(source, "short", c.locator)),
          bibliography: renderMarked(citationParts(source, "bibliography", c.locator)),
        };
        expect(got).toEqual({ full: c.full, short: c.short, bibliography: c.bibliography });
      });
    }
  }
});

describe("pageRange", () => {
  it.each([
    ["40-52", "40\u201352"],
    ["40 - 52", "40\u201352"],
    ["40\u201352", "40\u201352"],
    ["e0123", "e0123"],
    ["A1", "A1"],
    ["40, 45", "40, 45"],
    ["A-1", "A-1"],
  ])("%s prints as %s", (typed, printed) => expect(pageRange(typed)).toBe(printed));
});
