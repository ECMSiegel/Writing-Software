import { describe, expect, it } from "vitest";
import type { Source } from "../types";
import {
  archiveLocationOf, archiveOf, articleNumberOf, durationOf, eventDateOf, eventPlaceOf, genreOf, isUnpublished,
  mediumOf, normalizeThesisGenre, periodicalKindOf, reportNumberOf, sectionOf,
} from "./fields";

const base = (extra: Partial<Source> = {}): Source => ({ id: "x", kind: "other", title: "T", authors: [], ...extra });

describe("typed field wins, old cslData key fills in", () => {
  it("typed value (trimmed) beats the raw key", () => {
    const s = base({
      genre: " PhD diss. ", archive: "Typed", archiveLocation: "L1", medium: "film", duration: "1:00", eventPlace: "Here",
      cslData: { genre: "Old", archive: "OldA", archive_location: "OldL", medium: "audio", dimensions: "9", "event-place": "There" },
    });
    expect(genreOf(s)).toBe("PhD diss.");
    expect(archiveOf(s)).toBe("Typed");
    expect(archiveLocationOf(s)).toBe("L1");
    expect(mediumOf(s)).toBe("film");
    expect(durationOf(s)).toBe("1:00");
    expect(eventPlaceOf(s)).toBe("Here");
  });
  it("blank typed value falls back to the old key", () => {
    const s = base({
      genre: "  ", archive: "", cslData: { genre: "TED Talk", archive: "ProQuest", archive_location: "9876543", medium: "video", dimensions: "9 min., 15 sec.", "event-place": "Boston, MA" },
    });
    expect(genreOf(s)).toBe("TED Talk");
    expect(archiveOf(s)).toBe("ProQuest");
    expect(archiveLocationOf(s)).toBe("9876543");
    expect(mediumOf(s)).toBe("video");
    expect(durationOf(s)).toBe("9 min., 15 sec.");
    expect(eventPlaceOf(s)).toBe("Boston, MA");
  });
  it("reads the thesis, interview and talk shapes the old fixtures use", () => {
    const thesis = base({ kind: "thesis", cslData: { type: "thesis", genre: "PhD diss.", archive: "ProQuest", archive_location: "9876543" } });
    expect([genreOf(thesis), archiveOf(thesis), archiveLocationOf(thesis)]).toEqual(["PhD diss.", "ProQuest", "9876543"]);
    const interview = base({ kind: "interview", cslData: { type: "interview", medium: "audio", dimensions: "37:58" } });
    expect([mediumOf(interview), durationOf(interview)]).toEqual(["audio", "37:58"]);
    const talk = base({ kind: "media", cslData: { type: "speech", genre: "TED Talk", "event-place": "Boston, MA", "event-date": { "date-parts": [[2025, 4]] }, medium: "video", dimensions: "9 min., 15 sec." } });
    expect([genreOf(talk), eventPlaceOf(talk), eventDateOf(talk), mediumOf(talk), durationOf(talk)]).toEqual(["TED Talk", "Boston, MA", "2025-04", "video", "9 min., 15 sec."]);
  });
  it("nothing anywhere gives an empty string", () => {
    const s = base();
    for (const read of [genreOf, archiveOf, archiveLocationOf, mediumOf, durationOf, eventPlaceOf, eventDateOf]) expect(read(s)).toBe("");
  });
  it("ignores a non-string raw value", () => {
    expect(genreOf(base({ cslData: { genre: 5 } }))).toBe("");
  });
});

describe("eventDateOf", () => {
  it("typed value wins", () => {
    expect(eventDateOf(base({ eventDate: "2025-05-06", cslData: { "event-date": { "date-parts": [[2020, 1]] } } }))).toBe("2025-05-06");
  });
  it("reads month-year and full date-parts, and a Month yyyy string", () => {
    expect(eventDateOf(base({ cslData: { "event-date": { "date-parts": [[2025, 4]] } } }))).toBe("2025-04");
    expect(eventDateOf(base({ cslData: { "event-date": { "date-parts": [[2025, 4, 9]] } } }))).toBe("2025-04-09");
    expect(eventDateOf(base({ cslData: { "event-date": "April 2025" } }))).toBe("2025-04");
  });
  it("any other shape gives empty", () => {
    expect(eventDateOf(base({ cslData: { "event-date": { "date-parts": [[2025]] } } }))).toBe("");
    expect(eventDateOf(base({ cslData: { "event-date": { "date-parts": [[2025, 13]] } } }))).toBe("");
    expect(eventDateOf(base({ cslData: { "event-date": { raw: "x" } } }))).toBe("");
    expect(eventDateOf(base({ cslData: { "event-date": "sometime" } }))).toBe("");
    expect(eventDateOf(base({ cslData: { "event-date": 5 } }))).toBe("");
  });
});

describe("periodicalKindOf", () => {
  it("typed value wins; old article-magazine gives magazine; article-newspaper gives newspaper", () => {
    expect(periodicalKindOf(base({ periodicalKind: "magazine", cslData: { type: "article-newspaper" } }))).toBe("magazine");
    expect(periodicalKindOf(base({ cslData: { type: "article-magazine" } }))).toBe("magazine");
    expect(periodicalKindOf(base({ cslData: { type: "article-newspaper" } }))).toBe("newspaper");
    expect(periodicalKindOf(base())).toBe("newspaper");
  });
});

describe("typed-only readers", () => {
  it("never fall back to number, issue or section in cslData", () => {
    const s = base({ cslData: { number: "21-04", issue: "3", section: "A", "number-of-pages": "9" } });
    expect(reportNumberOf(s)).toBe("");
    expect(articleNumberOf(s)).toBe("");
    expect(sectionOf(s)).toBe("");
  });
  it("read the typed field trimmed", () => {
    const s = base({ reportNumber: " 21-04 ", articleNumber: "e0457", section: " A ", unpublished: true });
    expect([reportNumberOf(s), articleNumberOf(s), sectionOf(s)]).toEqual(["21-04", "e0457", "A"]);
    expect(isUnpublished(s)).toBe(true);
    expect(isUnpublished(base())).toBe(false);
    expect(isUnpublished(base({ unpublished: false }))).toBe(false);
  });
});

describe("normalizeThesisGenre", () => {
  it("normalises the common spellings and keeps the rest as typed", () => {
    expect(normalizeThesisGenre("PhD thesis")).toBe("PhD diss.");
    expect(normalizeThesisGenre("Ph.D. dissertation")).toBe("PhD diss.");
    expect(normalizeThesisGenre("PhD diss.")).toBe("PhD diss.");
    expect(normalizeThesisGenre("Master's thesis")).toBe("master's thesis");
    expect(normalizeThesisGenre("masters thesis")).toBe("master's thesis");
    expect(normalizeThesisGenre("  Honors thesis ")).toBe("Honors thesis");
    expect(normalizeThesisGenre("   ")).toBe("");
    expect(normalizeThesisGenre("")).toBe("");
  });
});
