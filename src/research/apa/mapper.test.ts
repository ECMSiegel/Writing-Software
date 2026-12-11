import { describe, expect, it } from "vitest";
import type { Source, SourceCreator } from "../types";
import { apaInputKey } from "./types";
import { locatorToCsl, sourceToCsl } from "./mapper";

const src = (over: Partial<Source> = {}): Source => ({ id: "s1", kind: "book", title: "Lamps and ledgers", authors: [], ...over });
const person = (family: string, given: string, role = "author", extra: Partial<SourceCreator> = {}): SourceCreator => ({ role, family, given, ...extra });

describe("sourceToCsl: kinds", () => {
  it.each([
    [{ kind: "book" }, "book"],
    [{ kind: "journal" }, "article-journal"],
    [{ kind: "website" }, "webpage"],
    [{ kind: "chapter" }, "chapter"],
    [{ kind: "thesis" }, "thesis"],
    [{ kind: "report" }, "report"],
    [{ kind: "conference" }, "paper-conference"],
    [{ kind: "newspaper" }, "article-newspaper"],
    [{ kind: "newspaper", periodicalKind: "newspaper" }, "article-newspaper"],
    [{ kind: "newspaper", periodicalKind: "magazine" }, "article-magazine"],
    [{ kind: "interview" }, "interview"],
    [{ kind: "interview", unpublished: false }, "interview"],
    [{ kind: "interview", unpublished: true }, "personal_communication"],
    [{ kind: "media" }, "motion_picture"],
    [{ kind: "media", medium: "video" }, "motion_picture"],
    [{ kind: "media", medium: "Audio podcast episode" }, "broadcast"],
    [{ kind: "other" }, "document"],
  ] as [Partial<Source>, string][])("%j -> %s", (over, type) => {
    expect(sourceToCsl(src(over)).type).toBe(type);
  });
  it("keeps id and title", () => {
    expect(sourceToCsl(src({ id: "x9", title: "A title" }))).toMatchObject({ id: "x9", title: "A title" });
  });
  it("writes only the fields a source has", () => {
    expect(Object.keys(sourceToCsl(src()))).toEqual(["id", "type", "title"]);
  });
});

describe("sourceToCsl: names", () => {
  it("maps each role to its own name list", () => {
    const c = sourceToCsl(src({
      creators: [
        person("Okafor", "Ngozi"),
        person("Lindqvist", "Sara", "editor"),
        person("Menon", "Ravi", "translator"),
        person("Park", "Jin", "interviewer"),
        person("Ito", "Mei", "director"),
        person("Lindgren", "Tomas", "host"),
      ],
    }));
    expect(c.author).toEqual([{ family: "Okafor", given: "Ngozi" }]);
    expect(c.editor).toEqual([{ family: "Lindqvist", given: "Sara" }]);
    expect(c.translator).toEqual([{ family: "Menon", given: "Ravi" }]);
    expect(c.interviewer).toEqual([{ family: "Park", given: "Jin" }]);
    expect(c.director).toEqual([{ family: "Ito", given: "Mei" }]);
    expect(c.host).toEqual([{ family: "Lindgren", given: "Tomas" }]);
  });
  it("also maps the producer and composer roles the source form offers", () => {
    const c = sourceToCsl(src({ creators: [person("Ito", "Mei", "producer"), person("Bach", "Anna", "composer")] }));
    expect(c.producer).toEqual([{ family: "Ito", given: "Mei" }]);
    expect(c.composer).toEqual([{ family: "Bach", given: "Anna" }]);
  });
  it("keeps author order and leaves out a role with no names", () => {
    const c = sourceToCsl(src({ creators: [person("B", "Bo"), person("A", "Al")] }));
    expect(c.author?.map((n) => n.family)).toEqual(["B", "A"]);
    expect(c).not.toHaveProperty("editor");
  });
  it("a literal name with no family is a group author", () => {
    expect(sourceToCsl(src({ creators: [{ role: "author", literal: "Greenway Institute" }] })).author).toEqual([{ literal: "Greenway Institute" }]);
  });
  it("an organization is a group author even when it has a family field", () => {
    const c = sourceToCsl(src({ creators: [{ role: "author", literal: "World Health Organization", organization: true, abbreviation: "WHO" }] }));
    expect(c.author).toEqual([{ literal: "World Health Organization" }]);
    expect(JSON.stringify(c)).not.toContain("WHO");
  });
  it("a suffix becomes a comma suffix", () => {
    expect(sourceToCsl(src({ creators: [person("Hale", "Marcus R.", "author", { suffix: "Jr." })] })).author).toEqual([
      { family: "Hale", given: "Marcus R.", suffix: "Jr.", "comma-suffix": true },
    ]);
  });
  it("legacy authors[] are used only when there is no author creator", () => {
    expect(sourceToCsl(src({ authors: ["Ngozi Okafor", "Sara Lindqvist"] })).author).toEqual([
      { family: "Okafor", given: "Ngozi" },
      { family: "Lindqvist", given: "Sara" },
    ]);
    const c = sourceToCsl(src({ authors: ["Ngozi Okafor"], creators: [person("Brandt", "Lena")] }));
    expect(c.author).toEqual([{ family: "Brandt", given: "Lena" }]);
    const editorOnly = sourceToCsl(src({ authors: ["Ngozi Okafor"], creators: [person("Lindqvist", "Sara", "editor")] }));
    expect(editorOnly.author).toEqual([{ family: "Okafor", given: "Ngozi" }]);
  });
  it("legacy authors: last word is the family, a one-word name has no given", () => {
    expect(sourceToCsl(src({ authors: ["Marcus R. Hale"] })).author).toEqual([{ family: "Hale", given: "Marcus R." }]);
    expect(sourceToCsl(src({ authors: ["Plato"] })).author).toEqual([{ family: "Plato" }]);
  });
  it.each([
    ["Marcus R. Hale Jr.", "Jr."],
    ["Marcus R. Hale, Jr", "Jr."],
    ["Marcus R. Hale Sr.", "Sr."],
    ["Henry Ford II", "II"],
    ["Henry Ford III", "III"],
    ["Henry Ford IV", "IV"],
  ])("legacy author %s has the suffix %s", (line, suffix) => {
    const n = sourceToCsl(src({ authors: [line] })).author?.[0];
    expect(n?.suffix).toBe(suffix);
    expect(n?.["comma-suffix"]).toBe(true);
    expect(n?.family).toBe(line.replace(/,?\s+(Jr\.?|Sr\.?|II|III|IV)$/, "").split(" ").pop());
  });
  it("blank legacy lines are skipped", () => {
    expect(sourceToCsl(src({ authors: ["", "  "] }))).not.toHaveProperty("author");
  });
});

describe("sourceToCsl: dates", () => {
  it("a year is a year, a full date is a full date, a month is a month", () => {
    expect(sourceToCsl(src({ year: "2019" })).issued).toEqual({ "date-parts": [[2019]] });
    expect(sourceToCsl(src({ publishedDate: "2019-05-03" })).issued).toEqual({ "date-parts": [[2019, 5, 3]] });
    expect(sourceToCsl(src({ publishedDate: "2019-05" })).issued).toEqual({ "date-parts": [[2019, 5]] });
  });
  it("publishedDate wins over year", () => {
    expect(sourceToCsl(src({ year: "2019", publishedDate: "2019-05-03" })).issued).toEqual({ "date-parts": [[2019, 5, 3]] });
  });
  it("other text stays as typed; empty gives no date", () => {
    expect(sourceToCsl(src({ year: "in press" })).issued).toEqual({ literal: "in press" });
    expect(sourceToCsl(src({ year: "" })).issued).toBeUndefined();
    expect(sourceToCsl(src({ year: "  " })).issued).toBeUndefined();
  });
  it("originalDate and eventDate are mapped the same way", () => {
    const c = sourceToCsl(src({ originalDate: "1931", eventDate: "2019-06-12" }));
    expect(c["original-date"]).toEqual({ "date-parts": [[1931]] });
    expect(c["event-date"]).toEqual({ "date-parts": [[2019, 6, 12]] });
  });
  it("accessed is passed only when the page changes over time", () => {
    expect(sourceToCsl(src({ accessed: "2026-10-16" }))).not.toHaveProperty("accessed");
    expect(sourceToCsl(src({ accessed: "2026-10-16", changesOverTime: false }))).not.toHaveProperty("accessed");
    expect(sourceToCsl(src({ accessed: "2026-10-16", changesOverTime: true })).accessed).toEqual({ "date-parts": [[2026, 10, 16]] });
    expect(sourceToCsl(src({ changesOverTime: true }))).not.toHaveProperty("accessed");
  });
});

describe("sourceToCsl: other fields", () => {
  it("container: journal, container or website; dropped when it is the group author", () => {
    expect(sourceToCsl(src({ journal: "Journal of Lamps" }))["container-title"]).toBe("Journal of Lamps");
    expect(sourceToCsl(src({ container: "Edited Volume" }))["container-title"]).toBe("Edited Volume");
    expect(sourceToCsl(src({ website: "Greenway" }))["container-title"]).toBe("Greenway");
    expect(sourceToCsl(src({ journal: "J", container: "C", website: "W" }))["container-title"]).toBe("J");
    const group = { role: "author", literal: "Greenway Institute" };
    expect(sourceToCsl(src({ creators: [group], website: "Greenway Institute" }))).not.toHaveProperty("container-title");
    expect(sourceToCsl(src({ creators: [group], website: "Other Site" }))["container-title"]).toBe("Other Site");
  });
  it("publisher or institution; dropped when it is the group author", () => {
    expect(sourceToCsl(src({ publisher: "Press" })).publisher).toBe("Press");
    expect(sourceToCsl(src({ institution: "Lakeview College" })).publisher).toBe("Lakeview College");
    expect(sourceToCsl(src({ publisher: "P", institution: "I" })).publisher).toBe("P");
    const group = { role: "author", literal: "Greenway Institute" };
    expect(sourceToCsl(src({ creators: [group], publisher: "Greenway Institute" }))).not.toHaveProperty("publisher");
  });
  it("pages: a hyphen becomes an en dash", () => {
    expect(sourceToCsl(src({ pages: "12-19" })).page).toBe("12–19");
    expect(sourceToCsl(src({ pages: "12 - 19" })).page).toBe("12–19");
    expect(sourceToCsl(src({ pages: "12–19" })).page).toBe("12–19");
    expect(sourceToCsl(src({ pages: "45" })).page).toBe("45");
  });
  it.each([
    ["10.5555/ABC.1", "10.5555/ABC.1"],
    ["doi:10.5555/ABC.1", "10.5555/ABC.1"],
    ["DOI: 10.5555/ABC.1", "10.5555/ABC.1"],
    ["https://doi.org/10.5555/ABC.1", "10.5555/ABC.1"],
    ["https://dx.doi.org/10.5555/ABC.1", "10.5555/ABC.1"],
    ["  https://doi.org/10.5555/abc.1 ", "10.5555/abc.1"],
  ])("doi %s", (doi, out) => {
    expect(sourceToCsl(src({ doi })).DOI).toBe(out);
  });
  it("edition keeps digits only", () => {
    expect(sourceToCsl(src({ edition: "2nd ed." })).edition).toBe("2");
    expect(sourceToCsl(src({ edition: "3" })).edition).toBe("3");
    expect(sourceToCsl(src({ edition: "Revised" })).edition).toBe("Revised");
  });
  it("article and report numbers go to number with hyphens escaped", () => {
    expect(sourceToCsl(src({ articleNumber: "e0123456" })).number).toBe("e0123456");
    expect(sourceToCsl(src({ reportNumber: "21-04" })).number).toBe("21\\-04");
    expect(sourceToCsl(src({ kind: "media", episode: "41", season: "2" }))).toMatchObject({ number: "41", "collection-number": "2" });
  });
  it("copies the plain fields across", () => {
    const c = sourceToCsl(src({
      shortTitle: "Ledgers", event: "Garden Congress", eventPlace: "Riverton, OR", volume: "12", issue: "3",
      url: "https://example.org/x", isbn: "9780000000000", genre: "Doctoral dissertation", medium: "Video",
      archive: "ProQuest", archiveLocation: "Box 4", section: "B", status: "in press",
    }));
    expect(c).toMatchObject({
      "title-short": "Ledgers", "event-title": "Garden Congress", "event-place": "Riverton, OR", volume: "12", issue: "3",
      URL: "https://example.org/x", ISBN: "9780000000000", genre: "Doctoral dissertation", medium: "Video",
      archive: "ProQuest", archive_location: "Box 4", section: "B", status: "in press",
    });
  });
  it("never lets fields the engine does not read into the item", () => {
    const c = sourceToCsl(src({ manualFull: "x", manualShort: "y", manualBibliography: "z", cslData: { a: 1 }, cslId: "q", lookupNote: "n", duration: "9 min." }));
    expect(Object.keys(c)).toEqual(["id", "type", "title"]);
  });
  it("is plain data: the same source gives the same item and survives JSON", () => {
    const s = src({ creators: [person("Okafor", "Ngozi")], year: "2019", pages: "1-2" });
    expect(sourceToCsl(s)).toEqual(sourceToCsl(s));
    expect(JSON.parse(JSON.stringify(sourceToCsl(s)))).toEqual(sourceToCsl(s));
  });
});

describe("locatorToCsl", () => {
  it.each([
    ["104", "104", "page"],
    ["104-106", "104–106", "page"],
    ["104 - 106", "104–106", "page"],
    ["104–106", "104–106", "page"],
    ["p. 104", "104", "page"],
    ["pp. 104-106", "104–106", "page"],
    ["12a", "12a", "page"],
    ["para 4", "4", "paragraph"],
    ["para. 4", "4", "paragraph"],
    ["paragraph 4", "4", "paragraph"],
    ["chapter 3", "3", "chapter"],
    ["ch. 3", "3", "chapter"],
    ["3:15", "3:15", "none"],
    ["1:03:15", "1:03:15", "none"],
    ["12:04-12:50", "12:04-12:50", "none"],
    ["xiv", "xiv", "page"],
    ["table 2", "table 2", "page"],
  ])("%s -> %s (%s)", (text, locator, label) => {
    expect(locatorToCsl(text)).toEqual({ locator, label });
  });
  it("an empty locator has an empty label", () => {
    expect(locatorToCsl("")).toEqual({ locator: "", label: "" });
    expect(locatorToCsl("  ")).toEqual({ locator: "", label: "" });
  });
  it("a label the writer chose (Footnote.locatorLabel) decides what the number counts", () => {
    expect(locatorToCsl("4", "paragraph")).toEqual({ locator: "4", label: "paragraph" });
    expect(locatorToCsl("3", "chapter")).toEqual({ locator: "3", label: "chapter" });
    expect(locatorToCsl("104", "page")).toEqual({ locator: "104", label: "page" });
    expect(locatorToCsl("3:15", "timestamp")).toEqual({ locator: "3:15", label: "none" });
    expect(locatorToCsl("12", "timestamp")).toEqual({ locator: "12", label: "none" });
    expect(locatorToCsl("104", undefined)).toEqual({ locator: "104", label: "page" });
  });
});

describe("apaInputKey", () => {
  it("is the JSON of the input: equal input, equal key", () => {
    const a = { sources: [src()], listIds: ["s1"], clusters: [{ ids: ["f1"], cites: [{ sourceId: "s1", locator: "4", narrative: false }] }], noteCites: [] };
    expect(apaInputKey(a)).toBe(JSON.stringify(a));
    expect(apaInputKey(structuredClone(a))).toBe(apaInputKey(a));
    const b = structuredClone(a);
    b.clusters[0].cites[0].narrative = true;
    expect(apaInputKey(b)).not.toBe(apaInputKey(a));
  });
});
