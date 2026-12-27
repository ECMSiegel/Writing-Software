import { describe, expect, it } from "vitest";
import { parseBibtex } from "./bibtexImport";
import { parseCslJson } from "./cslImport";
import type { Source } from "./types";

const book = { id: "z1", type: "book", title: "A Book", author: [{ family: "Smith", given: "Jane" }], publisher: "Press", issued: { "date-parts": [[2019]] } };
describe("Zotero CSL JSON import", () => {
  it("maps books and journal articles", () => {
    const result = parseCslJson(JSON.stringify([book, { id: "z2", type: "article-journal", title: "An Article", author: [{ family: "Jones" }], "container-title": "Journal", volume: 4, issue: 2, page: "10-20", DOI: "10/test" }]), []);
    expect(result.sources).toHaveLength(2);
    expect(result.sources[0]).toMatchObject({ kind: "book", title: "A Book", authors: ["Jane Smith"], year: "2019", publisher: "Press", cslId: "z1", lookupNote: "Imported from Zotero" });
    expect(result.sources[1]).toMatchObject({ kind: "journal", journal: "Journal", authors: ["Jones"], volume: "4", issue: "2", pages: "10-20", doi: "10/test" });
  });
  it("keeps literal institutional authors and tolerates no author", () => {
    const result = parseCslJson(JSON.stringify([
      { type: "book", title: "Institution", author: [{ literal: "World Health Organization" }] },
      { type: "webpage", title: "No author" },
    ]), []);
    expect(result.sources.map((s) => s.authors)).toEqual([["World Health Organization"], []]);
    expect(JSON.stringify(result)).not.toContain("undefined");
  });
  it("counts invalid records without titles", () => {
    expect(parseCslJson(JSON.stringify([{ type: "chapter" }, { type: "thesis" }]), []).skipped).toEqual({ invalid: 2 });
  });
  it("retains prototype-named types safely as raw other records", () => {
    const result = parseCslJson(JSON.stringify(["__proto__", "constructor", "toString"].map((type) => ({ type, title: type }))), []);
    expect(result.sources.map((source) => source.kind)).toEqual(["other", "other", "other"]);
    expect(result.sources.map((source) => source.cslData!.type)).toEqual(["__proto__", "constructor", "toString"]);
  });
  it("reports exact DOI matches for review without discarding any candidate", () => {
    const existing: Source[] = [
      { id: "e1", kind: "book", title: "A Book", authors: ["Jane Smith"], cslId: "z1" },
      { id: "e2", kind: "journal", title: "DOI title", authors: [], doi: "10.1234/doi" },
      { id: "e3", kind: "website", title: "Known title", authors: ["Alex Doe"] },
    ];
    const items = [book, { type: "book", title: "Different", DOI: "https://dx.doi.org/10.1234/DOI" }, { type: "webpage", title: "Known title", author: [{ family: "Doe", given: "Alex" }] }, { type: "book", title: "New", author: [] }];
    const result = parseCslJson(JSON.stringify(items), existing);
    expect(result.review.exactDuplicates.length).toBe(1);
    expect(result.sources.map((source) => source.title)).toEqual(["A Book", "Different", "Known title", "New"]);
    expect(result.review.exactDuplicates[0]).toMatchObject({ candidateIndex: 1, existingSourceIds: ["e2"], matchedBy: ["doi"] });
    expect(existing.map((source) => source.id)).toEqual(["e1", "e2", "e3"]);
  });
  it("retains different works with the same title and first surname", () => {
    const existing: Source[] = [{ id: "old", kind: "journal", title: "Shared title", authors: ["Jane Smith"], year: "2020", doi: "10.1234/old" }];
    const result = parseCslJson(JSON.stringify([{ type: "article-journal", title: "Shared title", author: [{ given: "John", family: "Smith" }], issued: { "date-parts": [[2024]] }, DOI: "10.1234/new" }]), existing);
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0].doi).toBe("10.1234/new");
  });
  it("does not treat a bare CSL id from another export as globally unique", () => {
    const result = parseCslJson(JSON.stringify([{ ...book, title: "Another work", DOI: "10.1234/new" }]), [{ id: "old", kind: "book", title: "Old work", authors: [], cslId: "z1", doi: "10.1234/old" }]);
    expect(result.sources).toHaveLength(1);
  });
  it("retains unsupported raw CSL records and corporate creator identity", () => {
    const item = { id: "raw-1", type: "custom-record", title: "Corporate archive", author: [{ literal: "Coastal Research Council" }], custom: { nested: ["保留", 17] } };
    const result = parseCslJson(JSON.stringify([item]), []);
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0]).toMatchObject({ kind: "other", cslData: item, creators: [{ role: "author", literal: "Coastal Research Council" }] });
  });
  it("preserves chapter type, edition, editor and full issued date", () => {
    const item = { type: "chapter", title: "Estuaries", author: [{ given: "Mina", family: "Chen" }], editor: [{ literal: "Research Collective" }], "container-title": "Coastal Methods", edition: "2", issued: { "date-parts": [[2024, 5, 2]] } };
    const result = parseCslJson(JSON.stringify([item]), []);
    expect(result.sources[0]).toMatchObject({ kind: "chapter", container: "Coastal Methods", edition: "2", publishedDate: "2024-05-02", creators: [{ role: "author", given: "Mina", family: "Chen" }, { role: "editor", literal: "Research Collective" }], cslData: item });
  });
  it("rejects text that is not a CSL JSON array", () => {
    expect(() => parseCslJson("{bad", [])).toThrow("This file is not a CSL JSON export from Zotero.");
    expect(() => parseCslJson("{}", [])).toThrow("This file is not a CSL JSON export from Zotero.");
  });
  it("reads raw-only dates and title-short", () => {
    const result = parseCslJson(JSON.stringify({ items: [{ type: "post-weblog", title: "Post", "title-short": "Short", issued: { raw: "2019" }, accessed: { raw: "2024-01-02" } }] }), []);
    expect(result.sources[0]).toMatchObject({ kind: "website", title: "Post", shortTitle: "Short", year: "2019", accessed: "2024-01-02" });
  });
  it("takes no whole day from a date whose parts hold words", () => {
    for (const parts of [["2020", "April"], ["circa 1850"]]) {
      const date = { "date-parts": [parts] };
      const [source] = parseCslJson(JSON.stringify([{ type: "webpage", title: "T", issued: date, accessed: date }]), []).sources;
      expect(source.accessed).toBeUndefined();
      expect(source.publishedDate).toBeUndefined();
    }
  });
  describe("new source details (CH-15)", () => {
    const one = (item: Record<string, unknown>) => parseCslJson(JSON.stringify([item]), []).sources[0];
    it("reads number as a report number or an article number by type", () => {
      expect(one({ type: "report", title: "R", number: "TR-9" })).toMatchObject({ kind: "report", reportNumber: "TR-9" });
      expect(one({ type: "article-journal", title: "A", number: "e0123" })).toMatchObject({ kind: "journal", articleNumber: "e0123" });
      expect(one({ type: "article-journal", title: "A", number: "e0123" })).not.toHaveProperty("reportNumber");
      expect(one({ type: "report", title: "R", number: "TR-9" })).not.toHaveProperty("articleNumber");
    });
    it("reads genre, medium, duration, archive, place, section and status", () => {
      expect(one({ type: "thesis", title: "T", genre: "PhD thesis", archive: "ProQuest", archive_location: "123" })).toMatchObject({ genre: "PhD diss.", archive: "ProQuest", archiveLocation: "123" });
      expect(one({ type: "thesis", title: "T", genre: "Master's thesis" })).toMatchObject({ genre: "master's thesis" });
      expect(one({ type: "report", title: "R", genre: "White paper" })).toMatchObject({ genre: "White paper" });
      expect(one({ type: "interview", title: "I", medium: "Audio", dimensions: "37:58", "event-place": "Boston", section: "A", status: "forthcoming" })).toMatchObject({ medium: "Audio", duration: "37:58", eventPlace: "Boston", section: "A", status: "forthcoming" });
    });
    it("writes event and original dates as yyyy, yyyy-mm or yyyy-mm-dd", () => {
      expect(one({ type: "paper-conference", title: "C", "event-date": { "date-parts": [[2021]] } })).toMatchObject({ eventDate: "2021" });
      expect(one({ type: "paper-conference", title: "C", "event-date": { "date-parts": [[2021, 3]] } })).toMatchObject({ eventDate: "2021-03" });
      expect(one({ type: "paper-conference", title: "C", "event-date": { "date-parts": [[2021, 3, 9]] } })).toMatchObject({ eventDate: "2021-03-09" });
      expect(one({ type: "book", title: "B", "original-date": { "date-parts": [[1859, 11]] } })).toMatchObject({ originalDate: "1859-11" });
    });
    it("reads season and episode for media", () => {
      expect(one({ type: "broadcast", title: "M", "collection-number": "2", number: "5" })).toMatchObject({ kind: "media", season: "2", episode: "5" });
    });
    it("files magazine articles as newspaper kind with periodicalKind magazine", () => {
      const magazine = one({ type: "article-magazine", title: "M", "container-title": "Harper's" });
      expect(magazine).toMatchObject({ kind: "newspaper", periodicalKind: "magazine", container: "Harper's" });
      expect(magazine).not.toHaveProperty("journal");
      expect(one({ type: "article-newspaper", title: "N" })).toMatchObject({ kind: "newspaper" });
      expect(one({ type: "article-newspaper", title: "N" })).not.toHaveProperty("periodicalKind");
    });
    it("keeps a month-only issued date as yyyy-mm", () => {
      expect(one({ type: "article-magazine", title: "M", issued: { "date-parts": [[2024, 5]] } })).toMatchObject({ publishedDate: "2024-05", year: "2024" });
      expect(one({ type: "book", title: "B", issued: { "date-parts": [[2024]] } })).not.toHaveProperty("publishedDate");
    });
    it("warns plainly for a type it files as Other", () => {
      const result = parseCslJson(JSON.stringify([{ type: "dataset", title: "Tides" }]), []);
      expect(result.warnings).toContain("“Tides” uses dataset; it is filed as Other and printed in a general form. Check it before citing.");
    });
  });
});

describe("an issued range of years", () => {
  const year = (issued: unknown) => parseCslJson(JSON.stringify([{ id: "a", type: "book", title: "Set", issued }]), []).sources[0].year;
  it("keeps both years, as they would be typed", () => {
    expect(year({ "date-parts": [[2019], [2022]] })).toBe("2019–2022");
    expect(year({ "date-parts": [["2019", "5", "1"], ["2022", "1", "1"]] })).toBe("2019–2022");
    const [bib] = parseBibtex("@book{k, title={Set}, date={2019/2022}}", []).sources;
    expect(bib.year).toBe("2019–2022");
  });
  it("is one year when the two ends say the same, or the second says nothing", () => {
    expect(year({ "date-parts": [[2019, 5, 1], [2019, 5, 3]] })).toBe("2019");
    expect(year({ "date-parts": [[2019], []] })).toBe("2019");
    expect(year({ "date-parts": [[2019], [0]] })).toBe("2019");
    const [bib] = parseBibtex("@book{k, title={Set}, date={2019/}}", []).sources;
    expect(bib.year).toBe("2019");
  });
});

// The form's Date box is what prints for these kinds, and what Chicago asks for.
describe("the Date box of an imported source", () => {
  const one = (item: object) => parseCslJson(JSON.stringify([{ id: "a", title: "T", ...item }]), []).sources[0];
  const on = (...parts: number[]) => ({ "date-parts": [parts] });
  it("holds the issued date of a video or audio item that has no date of its own for that box", () => {
    expect(one({ type: "motion_picture", issued: on(2019, 5, 6) }).eventDate).toBe("2019-05-06");
    expect(one({ type: "broadcast", medium: "Video recording", issued: on(2019) }).eventDate).toBe("2019");
    expect(one({ type: "speech", issued: on(2019), "event-date": on(2018, 1, 2) }).eventDate).toBe("2018-01-02");
    for (const medium of ["film", "Podcast"]) expect(one({ type: "motion_picture", medium, issued: on(2019, 5, 6) })).not.toHaveProperty("eventDate");
    expect(one({ type: "book", issued: on(2019, 5, 6) })).not.toHaveProperty("eventDate");
  });
  it("holds a year alone for a newspaper, an interview or a podcast", () => {
    for (const item of [{ type: "article-newspaper" }, { type: "interview" }, { type: "broadcast", medium: "podcast" }])
      expect(one({ ...item, issued: on(2019) }).publishedDate).toBe("2019");
    expect(one({ type: "book", issued: on(2019) })).not.toHaveProperty("publishedDate");
  });
});
