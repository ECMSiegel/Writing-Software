import { describe, expect, it } from "vitest";
import type { Source } from "../types";
import { citationParts } from "../citations";
import { loadFixtures, renderMarked, type Fixture } from "./fixtures/load";

// All 51 Chicago fixtures together. Every expected text is transcribed from the research report and is
// unverified until the owner confirms it (verified: true needs a non-blank confirmedBy).
const groups = ["book", "chapter", "conference", "interview", "journal", "media", "names", "newspaper", "other", "report", "thesis", "website"];
const fixtures: Fixture[] = groups.flatMap((group) => loadFixtures(group));

describe("Chicago 18 fixtures (unverified)", () => {
  it("holds exactly F01 to F51, each once, each with a boolean verified and a non-blank from", () => {
    const wanted = Array.from({ length: 51 }, (_, n) => `F${String(n + 1).padStart(2, "0")}`);
    expect(fixtures.map((f) => f.id).sort()).toEqual(wanted);
    for (const f of fixtures) {
      expect(typeof f.verified, f.id).toBe("boolean");
      expect(typeof f.from === "string" && f.from.trim() !== "", `${f.id} from`).toBe(true);
      if (f.verified) expect(f.confirmedBy?.trim(), `${f.id} confirmedBy`).toBeTruthy();
    }
    const count = (level: string) => fixtures.filter((f) => f.confidence === level).length;
    console.info(`Chicago fixtures by confidence: HIGH ${count("HIGH")}, MEDIUM ${count("MEDIUM")}, LOW ${count("LOW")}; verified ${fixtures.filter((f) => f.verified).length} of ${fixtures.length}`);
  });

  const cases = fixtures.flatMap((f) => f.cases.map((c) => ({ id: f.id, group: f.group, source: f.source as unknown as Source, c })));
  it.each(cases)("$id ($group) locator \"$c.locator\" prints the full, short and bibliography forms", ({ source, c }) => {
    const got = {
      full: renderMarked(citationParts(source, "full", c.locator)),
      short: renderMarked(citationParts(source, "short", c.locator)),
      bibliography: renderMarked(citationParts(source, "bibliography", c.locator)),
    };
    // A form the fixture leaves null is not checked.
    const want = {
      full: c.full ?? got.full,
      short: c.short ?? got.short,
      bibliography: c.bibliography ?? got.bibliography,
    };
    expect(got).toEqual(want);
  });
});
