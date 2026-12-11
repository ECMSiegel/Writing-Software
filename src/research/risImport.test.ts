import { describe, expect, it } from "vitest";
import { parseRis, RIS_MAX_ENTRIES } from "./risImport";

const fixture = `TY  - JOUR
AU  - Smith, Jane
AU  - Doe, John Q.
TI  - A Useful Article
JO  - Journal of Tests
PY  - 2024/05/02
VL  - 12
IS  - 3
SP  - 10
EP  - 18
DO  - https://doi.org/10.1234/Example.7
ER  -
TY  - BOOK
AU  - Research Collective
TI  - Another Work
PB  - Example Press
CY  - Boston
PY  - 2020
SN  - 9780000000000
ER  -`;

describe("RIS import", () => {
  it("maps repeated authors and common article and book fields through CSL review", () => {
    const result = parseRis(fixture, []);
    expect(result.sources).toHaveLength(2);
    expect(result.sources[0]).toMatchObject({
      kind: "journal", title: "A Useful Article", authors: ["Jane Smith", "John Q. Doe"],
      journal: "Journal of Tests", year: "2024", volume: "12", issue: "3", pages: "10–18",
      doi: "10.1234/Example.7", lookupNote: "Imported from RIS",
    });
    expect(result.sources[1]).toMatchObject({ kind: "book", title: "Another Work", publisher: "Example Press", year: "2020", isbn: "9780000000000" });
    expect(result.review.newSources).toHaveLength(2);
  });

  it("skips malformed records with warnings and refuses oversized input", () => {
    const result = parseRis("TY  - JOUR\nER  -\n" + fixture, []);
    expect(result.sources).toHaveLength(2);
    expect(result.skipped.invalid).toBe(1);
    expect(result.warnings.join(" ")).toMatch(/skipped/i);
    expect(() => parseRis("x".repeat(5 * 1024 * 1024 + 1), [])).toThrow(/larger than 5 MB/i);
    expect(() => parseRis("TY  - GEN\nER  -\n".repeat(RIS_MAX_ENTRIES + 1), [])).toThrow(/more than 5000 records/i);
    expect(() => parseRis("AU  - stray\n", [])).toThrow(/does not contain any RIS records/i);
  });

  it("reads the container from T2/BT, editors from A2/ED, and puts SN in ISBN only for books", () => {
    const text = `TY  - CHAP
TI  - A Chapter
AU  - Smith, Jane
A2  - Editor, Ed
T2  - The Book
SN  - 978-0-00-000000-2
ER  -
TY  - JOUR
TI  - An Article
T2  - Journal of Things
ED  - Other, Olive
SN  - 1234-5678
ER  -
TY  - BOOK
TI  - Titled Book
SN  - 9780000000000
ER  -
`;
    const [chapter, article, book] = parseRis(text, []).sources;
    expect(chapter.container).toBe("The Book");
    expect(chapter.creators).toEqual([{ role: "author", given: "Jane", family: "Smith" }, { role: "editor", given: "Ed", family: "Editor" }]);
    expect(chapter.isbn).toBe("978-0-00-000000-2");
    expect(article.journal).toBe("Journal of Things");
    expect(article.creators).toEqual([{ role: "editor", given: "Olive", family: "Other" }]);
    expect(article.isbn).toBeUndefined();
    expect(book.isbn).toBe("9780000000000");
  });

  it("reads AU of an edited book as editors", () => {
    const [book] = parseRis("TY  - EDBOOK\nTI  - Collected\nAU  - Lead, Lee\nER  -\n", []).sources;
    expect(book.creators).toEqual([{ role: "editor", given: "Lee", family: "Lead" }]);
  });
});

describe("RIS import: new source details (CH-16)", () => {
  it("reads C7 on a journal article as the article number and M1 on a report as the report number", () => {
    const result = parseRis(`TY  - JOUR
TI  - Eels
JO  - Fish Journal
C7  - e0457
PY  - 2020
ER  -
TY  - RPRT
TI  - Water Report
PB  - Hydro Lab
M1  - 21-04
PY  - 2017
ER  -`, []);
    expect(result.sources[0]).toMatchObject({ kind: "journal", articleNumber: "e0457" });
    expect(result.sources[1]).toMatchObject({ kind: "report", reportNumber: "21-04" });
  });
  it("files a magazine and a newspaper article as newspaper kind, marked", () => {
    const result = parseRis(`TY  - MAG
TI  - Tides
T2  - Sea Monthly
PY  - 2020
ER  -
TY  - NEWS
TI  - Floods
T2  - The Daily
PY  - 2020
ER  -`, []);
    expect(result.sources[0]).toMatchObject({ kind: "newspaper", periodicalKind: "magazine" });
    expect(result.sources[1].kind).toBe("newspaper");
    expect(result.sources[1].periodicalKind).toBeUndefined();
  });
});
