import { describe, expect, it } from "vitest";
import { parseEnw } from "./enwImport";

const fixture = `%0 Journal Article
%A Smith, Jane
%A Doe, John Q.
%T A Study of Things
%J Testing Journal
%V 8
%N 2
%P 4-9
%D 2023
%R 10.5555/example.1
%U https://example.com/paper
%Z a tag we do not read

%0 Book Section
%A Lee, Ann
%E Ray, Sam
%T A Chapter
%B The Big Book
%I Press House
%C Boston
%D 2019
`;

describe("EndNote tagged (.enw) import", () => {
  it("reads several records with repeated authors and the usual tags", () => {
    const result = parseEnw(fixture, []);
    expect(result.sources).toHaveLength(2);
    expect(result.sources[0]).toMatchObject({
      kind: "journal", title: "A Study of Things", authors: ["Jane Smith", "John Q. Doe"], journal: "Testing Journal",
      volume: "8", issue: "2", pages: "4–9", year: "2023", doi: "10.5555/example.1", url: "https://example.com/paper",
      lookupNote: "Imported from EndNote",
    });
    expect(result.sources[1]).toMatchObject({ title: "A Chapter", authors: ["Ann Lee"], publisher: "Press House", year: "2019" });
    expect(result.review.newSources).toHaveLength(2);
  });

  it("starts a new record at each %0 line and skips records without a title", () => {
    const result = parseEnw("%0 Book\n%A Ng, Li\n%0 Book\n%T Kept\n%A Ng, Li\n", []);
    expect(result.sources).toHaveLength(1);
    expect(result.skipped.invalid).toBe(1);
    expect(result.warnings.join(" ")).toMatch(/skipped/i);
  });

  it("reads the editors of a book as the XML reader does: a series editor is left out and said", () => {
    const record = (type: string) => parseEnw(`%0 ${type}\n%A Lead, Lee\n%E Series, Sam\n%T Collected\n%D 2020\n`, []);
    const names = (result: ReturnType<typeof parseEnw>) => (result.sources[0].creators ?? []).map((c) => `${c.role} ${c.family}`);
    // %E is EndNote's Secondary Author: of a book its series editor. Of an edited book, %A are its editors.
    for (const [type, kept] of [["Book", ["author Lead"]], ["Edited Book", ["editor Lead"]]] as const) {
      const result = record(type);
      expect(names(result)).toEqual(kept);
      expect(result.warnings.join(" ")).toMatch(/translator or series editor/);
    }
    expect(names(parseEnw("%0 Book\n%E Only, Ed\n%T Gathered\n", []))).toEqual(["editor Only"]);
    // Also of a type that EndNote's tables do not name, or name no Secondary Author for.
    for (const type of ["Book Section", "Conference Paper", "Conference Proceeding", "Encyclopedia", "Dictionary", "Electronic Book",
      "Ancient Text", "Blog", "Music", "Press Release", "Serial", "Journal Article", "My Own Type"]) {
      const result = record(type);
      expect(names(result)).toEqual(["author Lead", "editor Series"]);
      expect(result.warnings.join(" ")).not.toMatch(/editor/);
    }
  });

  it("refuses a file with no %0 line, politely", () => {
    expect(() => parseEnw("hello\nworld", [])).toThrow(/does not contain any EndNote records/i);
    expect(() => parseEnw("%T Orphan\n%A Someone", [])).toThrow(/%0/);
  });

  it("refuses a file over 5 MB", () => {
    expect(() => parseEnw("x".repeat(5 * 1024 * 1024 + 1), [])).toThrow(/larger than 5 MB/i);
  });
});

describe("ENW import: magazine and newspaper (CH-16)", () => {
  it("files a Magazine Article as a marked newspaper-kind source and a Newspaper Article as a plain one", () => {
    const result = parseEnw(`%0 Magazine Article
%T Tides
%J Sea Monthly
%D 2020

%0 Newspaper Article
%T Floods
%J The Daily
%D 2020
`, []);
    expect(result.sources[0]).toMatchObject({ kind: "newspaper", periodicalKind: "magazine" });
    expect(result.sources[1].kind).toBe("newspaper");
    expect(result.sources[1].periodicalKind).toBeUndefined();
  });
});
