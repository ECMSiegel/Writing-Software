import { describe, expect, it } from "vitest";
import type { Source } from "../types";
import { citationParts } from "../citations";
import { loadFixtures, renderMarked } from "./fixtures/load";

describe("names fixtures (F02, F03, F04, F23) -- unverified Chicago text", () => {
  for (const fixture of loadFixtures("names")) {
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
