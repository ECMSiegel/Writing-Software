import { describe, expect, it } from "vitest";
import type { Source } from "../types";
import { citationParts } from "../citations";
import { loadFixtures, renderMarked } from "./fixtures/load";

describe("conference fixtures (F35-F37) -- unverified Chicago text", () => {
  for (const fixture of loadFixtures("conference")) {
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
