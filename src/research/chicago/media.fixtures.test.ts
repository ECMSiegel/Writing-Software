import { describe, expect, it } from "vitest";
import type { Source } from "../types";
import { citationParts } from "../citations";
import { formatApa } from "../apa/apaEngine";
import { loadFixtures, renderMarked } from "./fixtures/load";

describe("media fixtures (F46-F49) -- unverified Chicago text", () => {
  for (const fixture of loadFixtures("media")) {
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

describe("a creator row left empty", () => {
  const printed = (source: Source) => (["full", "short", "bibliography"] as const).map((mode) => renderMarked(citationParts(source, mode)));
  const apa = (source: Source) => formatApa({ sources: [source], listIds: [source.id], clusters: [], noteCites: [] }).references?.[0].text;
  it("prints no hole and is not counted", () => {
    const film: Source = { id: "f", kind: "media", medium: "film", title: "Dunkirk", year: "2017", authors: [], creators: [{ role: "director", given: "Christopher", family: "Nolan" }, { role: "director", given: " ", family: "" }] };
    expect(printed(film)).toEqual(["Christopher Nolan, dir., *Dunkirk* (2017).", "Nolan, *Dunkirk*.", "Nolan, Christopher, dir. *Dunkirk*. 2017."]);
    expect(apa(film)).toBe("Nolan, C. (Director). (2017). Dunkirk [Film].");
    const show: Source = { id: "p", kind: "media", medium: "podcast", title: "Ep", container: "Show", publishedDate: "2020-01-02", authors: [], creators: [{ role: "host", given: "Ann", family: "Lee" }, { role: "host", given: "", family: "" }] };
    expect(printed(show)[0]).toBe("Ann Lee, host, *Show*, podcast, “Ep,” January 2, 2020.");
    expect(printed(show)[1]).toBe("Lee, “Ep.”");
    expect(apa(show)).toContain("Lee, A. (Host).");
    const book: Source = { id: "b", kind: "book", title: "T", publisher: "P", year: "2020", authors: ["Jane Doe", ""], creators: [{ role: "author", literal: "Jane Doe" }, { role: "author", literal: "", organization: true }] };
    expect(printed(book)).toEqual(["Jane Doe, *T* (P, 2020).", "Jane Doe, *T*.", "Jane Doe. *T*. P, 2020."]);
    // The same in the Authors box: a second line that holds only a space.
    expect(printed({ ...book, creators: undefined, authors: ["Jane Doe", " "] })[0]).toBe("Jane Doe, *T* (P, 2020).");
  });
});
