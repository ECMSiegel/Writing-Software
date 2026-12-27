import { describe, expect, it } from "vitest";
import { bibliography, formatCitation } from "../citations";
import type { Source } from "../types";

// A title that ends in a sign, or that holds quotation marks, in every form that prints a title.
const person = (role: string) => ({ role, given: "Ann", family: "Lee" });
const base = { id: "s", authors: ["Ann Lee"] };
const quoted: Record<string, Omit<Source, "title">> = {
  journal: { ...base, kind: "journal", journal: "Journal", year: "2020" },
  website: { ...base, kind: "website", website: "Site", year: "2020" },
  "website, title only": { ...base, kind: "website" },
  "website, title and address": { ...base, kind: "website", url: "https://example.org/a" },
  chapter: { ...base, kind: "chapter", container: "A Book", year: "2020" },
  thesis: { ...base, kind: "thesis", institution: "MIT", genre: "PhD diss.", year: "2020" },
  newspaper: { ...base, kind: "newspaper", container: "Times", publishedDate: "2020-01-05" },
  "newspaper, unsigned": { ...base, authors: [], kind: "newspaper", container: "Times", publishedDate: "2020-01-05" },
  interview: { ...base, kind: "interview", container: "Radio", publishedDate: "2020-01-05", creators: [person("author"), { role: "interviewer", given: "Bo", family: "Ray" }] },
  "conference paper": { ...base, kind: "conference", event: "Annual Meeting", eventDate: "2020-01-05" },
  podcast: { ...base, kind: "media", medium: "podcast", container: "The Show", publishedDate: "2021-02-03", creators: [person("host")] },
  talk: { ...base, kind: "media", medium: "video", event: "TED", eventDate: "2019-05-01" },
  "other, in a container": { ...base, kind: "other", container: "A Box", year: "2020" },
  "other, described": { ...base, kind: "other", genre: "Letter", year: "2020" },
  "other, described, nothing else": { ...base, kind: "other", unpublished: true },
};
const italic: Record<string, Omit<Source, "title">> = {
  book: { ...base, kind: "book", publisher: "Pub", year: "2001" },
  "book, title only": { ...base, kind: "book" },
  "book, title and address": { ...base, kind: "book", url: "https://example.org/a" },
  "book, edited": { ...base, kind: "book", edition: "2", creators: [person("author"), person("editor")] },
  report: { ...base, kind: "report", publisher: "Pub", year: "2001" },
  "report, numbered": { ...base, kind: "report", reportNumber: "7", publisher: "Pub", year: "2001" },
  film: { ...base, kind: "media", medium: "film", publisher: "Pub", year: "2001", creators: [person("director")] },
  "other, like a book": { ...base, kind: "other", publisher: "Pub", year: "2001" },
  "other, title only": { ...base, kind: "other" },
};
const modes = [["full", ""], ["full", "12"], ["short", ""], ["short", "12"], ["bibliography", ""]] as const;
const forms = (source: Omit<Source, "title">, title: string) => {
  const s = { ...source, title } as Source;
  return [...modes.map(([mode, at]) => formatCitation(s, mode, at)), bibliography({ sources: [s], notes: [], footnotes: [] })[0].text];
};
const all = { ...quoted, ...italic };

describe("one sign at the end of a title", () => {
  const titles = ["Monsters, Inc.", "Life in the U.S.A.", "The Sea Is Wide.", "Why?", "Why Now!", "And Then...", "Asking “Why?”", "The Case of “Monsters, Inc.”", "She Said “No.”"];
  it.each(Object.entries(all))("%s", (_, source) => {
    for (const title of titles)
      for (const text of forms(source, title)) {
        expect(text.replace(/\.{3}/g, "…")).not.toMatch(/\.[”’]*\./);
        expect(text).not.toMatch(/[?!][”’]*\./);
        expect(text).toMatch(/[.?!][”’]*$/);
      }
  });

  it("holds for the names of the works a title stands in, and for names ending in Jr.", () => {
    const junior = { given: "Al", family: "King", suffix: "Jr." };
    for (const name of ["Monsters, Inc.", "What Now?"])
      for (const source of [
        { ...quoted.journal, journal: name },
        { ...quoted.journal, journal: name, year: "" },
        { ...quoted.website, website: name, year: "" },
        { ...quoted.website, website: name, year: "", url: "https://example.org/a" },
        { ...quoted.chapter, container: name },
        { ...quoted["newspaper, unsigned"], container: name },
        { ...quoted.podcast, container: name },
        { ...quoted["other, in a container"], container: name, year: "" },
      ])
        for (const text of forms(source, "A Page")) expect(text).not.toMatch(/[.?!]\./);
    for (const source of [
      { ...italic.book, creators: [person("author"), { ...junior, role: "editor" }] },
      { ...italic.book, creators: [person("author"), { ...junior, role: "translator" }] },
      { ...quoted.chapter, creators: [person("author"), { ...junior, role: "editor" }] },
      { ...quoted.chapter, edition: "2" },
      { ...quoted.interview, creators: [person("author"), { ...junior, role: "interviewer" }] },
    ])
      for (const text of forms(source, "A Page")) expect(text).not.toContain("..");
  });

  it("keeps the comma after a journal whose name starts with a quotation mark", () =>
    expect(formatCitation({ ...quoted.journal, title: "A Page", journal: "“Blue” Review", issue: "3" } as Source, "full")).toBe("Ann Lee, “A Page,” “Blue” Review, no. 3 (2020)."));

  it("the exported line drops a comma or a space typed at the end of a title", () => {
    for (const [title, printed] of [["The Sea,", "The Sea."], ["Monsters, Inc.,", "Monsters, Inc."], ["On “Being” ", "On “Being”."], ["And Then . . .", "And Then . . ."]])
      expect(bibliography({ sources: [{ ...italic["book, title only"], title } as Source], notes: [], footnotes: [] })[0].text).toBe(`Lee, Ann. ${printed}`);
  });

  it("the full stop of a described source goes inside a mark that ends its last field", () => {
    const note = (archive: string) => formatCitation({ ...quoted["other, described"], title: "A Page", archive } as Source, "full");
    expect(note("Papers of “Al”")).toBe("Ann Lee, “A Page,” letter, 2020, Papers of “Al.”");
    expect(note("Papers of “Al Jr.”")).toBe("Ann Lee, “A Page,” letter, 2020, Papers of “Al Jr.”");
  });

  it("prints a book, a report and a film like this", () => {
    const line = (kind: string, title: string) => formatCitation({ ...italic[kind], title } as Source, "bibliography");
    expect(line("book", "Monsters, Inc.")).toBe("Lee, Ann. Monsters, Inc. Pub, 2001.");
    expect(line("book, title only", "Monsters, Inc.")).toBe("Lee, Ann. Monsters, Inc.");
    expect(line("book, title and address", "Why?")).toBe("Lee, Ann. Why? https://example.org/a.");
    expect(line("report", "Why?")).toBe("Lee, Ann. Why? Pub, 2001.");
    expect(line("report, numbered", "Monsters, Inc.")).toBe("Lee, Ann. Monsters, Inc. Report no. 7. Pub, 2001.");
    expect(line("film", "Monsters, Inc.")).toBe("Lee, Ann, dir. Monsters, Inc. Pub, 2001.");
    expect(line("book", "Asking “Why?”")).toBe("Lee, Ann. Asking “Why?” Pub, 2001.");
  });
});

describe("a quoted title before a comma", () => {
  const note = (title: string) => formatCitation({ ...quoted.journal, title } as Source, "short", "12");
  it.each(Object.entries(quoted))("keeps the full stop of an abbreviation: %s", (_, source) => {
    for (const title of ["Monsters, Inc.", "Life in the U.S.A."])
      for (const text of forms(source, title)) expect(text).toMatch(new RegExp(`“${title.replace(/\./g, "\\.")},?”`));
    // The shortened title of a short note too.
    expect(formatCitation({ ...source, title: "A Study", shortTitle: "Monsters, Inc." } as Source, "short", "12")).toContain(source.medium === "podcast" ? "“A Study,” 12." : "“Monsters, Inc.,” 12.");
  });
  it.each(["Smith et al.", "Trees, Rocks, etc.", "King Jr.", "Hall & Co.", "Earning a Ph.D.", "At 9 a.m.", "Kramer vs.", "Baker St.", "MONSTERS, INC.", "Life in the U. S."])("an abbreviation: %s", (title) =>
    expect(note(title)).toBe(`Lee, “${title},” 12.`));
  it.each(["The Sea Is Wide.", "Yes or No.", "Vitamin C.", "Built with Node.js.", "Zinc.", "Fresco.", "Most."])("only the end of a sentence: %s", (title) =>
    expect(note(title)).toBe(`Lee, “${title.slice(0, -1)},” 12.`));
  it("keeps the three points of an ellipsis", () => {
    expect(note("And Then...")).toBe("Lee, “And Then...,” 12.");
    expect(note("And Then . . .")).toBe("Lee, “And Then . . .,” 12.");
  });
});

describe("quotation marks in a title", () => {
  it.each(Object.entries(quoted))("single inside a quoted one: %s", (_, source) => {
    for (const title of ["On “Being” There", "On \"Being\" There"])
      for (const text of forms(source, title)) expect(text).toMatch(/“On ‘Being’ There[.,]?”/);
  });
  it.each(Object.entries(italic))("double inside an italic one: %s", (_, source) => {
    for (const text of forms(source, "On “Being” There")) expect(text).toContain("On “Being” There");
  });
  it.each([
    ["On “Being”", "“On ‘Being,’”"],
    ["On \"Being\"", "“On ‘Being,’”"],
    ["“Being”", "“‘Being,’”"],
    ["Asking “Why?”", "“Asking ‘Why?’”"],
    ["Asking “Why?”.", "“Asking ‘Why?’”"],
    ["The Case of “Monsters, Inc.”", "“The Case of ‘Monsters, Inc.,’”"],
    ["She Said “The Sea Is Wide.”", "“She Said ‘The Sea Is Wide,’”"],
    ["“Good”/“Bad” and (“Odd”) Songs", "“‘Good’/‘Bad’ and (‘Odd’) Songs,”"],
    // Apostrophes, marks that are single already, and inches stay as they are.
    ["The ’90s", "“The ’90s,”"],
    ["At the Smiths’", "“At the Smiths’,”"],
    ["Don’t Call It “Rock ’n’ Roll”", "“Don’t Call It ‘Rock ’n’ Roll,’”"],
    ["On ‘Being’ There", "“On ‘Being’ There,”"],
    ["The 12\" and 7\" Records", "“The 12\" and 7\" Records,”"],
    ["The 12\" of \"Blue Monday\"", "“The 12\" of ‘Blue Monday,’”"],
    ["\"The 12\" Single\"", "“‘The 12\" Single,’”"],
    // German marks keep their pair, inside a pair too.
    ["Über „Sein“", "“Über „Sein“,”"],
    ["“Über „Sein“”", "“‘Über „Sein“,’”"],
    ["\"Über „Sein“ und Zeit\" Again", "“‘Über „Sein“ und Zeit’ Again,”"],
    ["„Sein“ and “Being”", "“„Sein“ and ‘Being,’”"],
    ["\"Apollo 13\" Again", "“‘Apollo 13’ Again,”"],
    ["\"Apollo 13\" and \"Apollo 14\"", "“‘Apollo 13’ and ‘Apollo 14,’”"],
    ["\"Apollo 13\" and a 12\"", "“‘Apollo 13’ and a 12\",”"],
  ])("%s", (title, printed) =>
    expect(formatCitation({ ...quoted.journal, title } as Source, "full")).toBe(`Ann Lee, ${printed} Journal (2020).`));
});

describe("spaces around a title", () => {
  const book: Source = { id: "s", kind: "book", title: "", authors: ["Ann Lee"], publisher: "Pub", year: "2020" };
  it.each(["Stop!", "Why?", "Monsters, Inc."])("%j: print as if they were not there", (title) => {
    for (const mode of ["full", "short", "bibliography"] as const)
      expect(formatCitation({ ...book, title: ` ${title} ` }, mode, "12")).toBe(formatCitation({ ...book, title }, mode, "12"));
  });
  it("a title of spaces only is no title", () => {
    expect(formatCitation({ ...book, title: "   " }, "full")).toContain("[Untitled source]");
    expect(formatCitation({ ...book, kind: "chapter", title: "   " }, "full")).toContain("Untitled source");
  });
});
