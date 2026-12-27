import { describe, expect, it } from "vitest";
import { loadFixtures, type Fixture } from "./fixtures/load";

// All 51 Chicago fixtures together. Every expected text is transcribed from the research report and is
// unverified until the owner confirms it (verified: true needs a non-blank confirmedBy).
const groups = ["book", "chapter", "conference", "interview", "journal", "media", "names", "newspaper", "other", "report", "thesis", "website"];
const fixtures: Fixture[] = groups.flatMap((group) => loadFixtures(group));

describe("Chicago 18 fixtures (unverified)", () => {
  it("holds exactly F01 to F51, each once", () => {
    const wanted = Array.from({ length: 51 }, (_, n) => `F${String(n + 1).padStart(2, "0")}`);
    expect(fixtures.map((f) => f.id).sort()).toEqual(wanted);
  });
});
