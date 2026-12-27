import { describe, it, expect } from "vitest";
import { formatCitation, bibliography } from "./citations";
import { parseBibtex } from "./bibtexImport";
import { parseCslJson } from "./cslImport";
import type { Source } from "./types";
const book: Source = {
  id: "b",
  kind: "book",
  title: "Interior Chinatown",
  authors: ["Charles Yu"],
  publisher: "Pantheon Books",
  year: "2020",
};
describe("Chicago 18 common-source citations", () => {
  it("omits publication city and produces full and short book notes", () => {
    expect(formatCitation(book, "full", "45")).toBe(
      "Charles Yu, Interior Chinatown (Pantheon Books, 2020), 45.",
    );
    expect(formatCitation(book, "short", "48")).toBe(
      "Yu, Interior Chinatown, 48.",
    );
  });
  it("inverts the first bibliography author", () =>
    expect(formatCitation(book, "bibliography")).toBe(
      "Yu, Charles. Interior Chinatown. Pantheon Books, 2020.",
    ));
  it("uses article page ranges only in bibliography and prefers DOI", () => {
    const s: Source = {
      id: "j",
      kind: "journal",
      title: "Article",
      authors: ["Jane Smith"],
      journal: "Journal",
      volume: "5",
      issue: "2",
      year: "2025",
      pages: "1–20",
      doi: "10.1234/example",
      url: "https://example.org",
    };
    expect(formatCitation(s, "full", "8")).toBe(
      "Jane Smith, “Article,” Journal 5, no. 2 (2025): 8, https://doi.org/10.1234/example.",
    );
    expect(formatCitation(s, "bibliography")).toContain(": 1–20.");
  });
  it("writes website dates in Chicago form and omits the access date when dated", () => {
    const site: Source = {
      id: "w",
      kind: "website",
      title: "A Page",
      authors: ["Jane Doe"],
      website: "Example",
      year: "2025-03-04",
      accessed: "2026-10-16",
      url: "https://example.org/page",
    };
    expect(formatCitation(site, "full")).toBe(
      "Jane Doe, “A Page,” Example, March 4, 2025, https://example.org/page.",
    );
    expect(formatCitation({ ...site, year: "" }, "full")).toBe(
      "Jane Doe, “A Page,” Example, accessed October 16, 2026, https://example.org/page.",
    );
  });
  it("sorts bibliography by author", () =>
    expect(
      bibliography({
        sources: [book, { ...book, id: "a", authors: ["Amy Abel"] }],
        notes: [],
        footnotes: [],
      }).map((x) => x.id),
    ).toEqual(["a", "b"]));
  it("uses the main title before a colon in short notes", () => {
    expect(formatCitation({ ...book, title: "Lamps and Ledgers: Keeping the Coastal Lights", authors: ["Marguerite Halloway"] }, "short", "48")).toBe("Halloway, Lamps and Ledgers, 48.");
  });
  it("prefers an explicit short title", () => {
    expect(formatCitation({ ...book, title: "Lamps and Ledgers: Keeping the Coastal Lights", shortTitle: "Ledgers", authors: ["Marguerite Halloway"] }, "short", "48")).toBe("Halloway, Ledgers, 48.");
  });
  it("uses short titles in journal notes", () => {
    expect(formatCitation({ id: "j", kind: "journal", title: "On Testing: A Method", shortTitle: "Testing", authors: ["Jane Smith"] }, "short", "12")).toBe("Smith, “Testing,” 12.");
  });
  it("does not add a period after a short title ending in question or exclamation punctuation", () => {
    const article: Source = {
      id: "j",
      kind: "journal",
      title: "Did It Work? An Evaluation",
      shortTitle: "Did It Work?",
      authors: ["Jane Smith"],
    };
    expect(formatCitation(article, "short")).toBe("Smith, “Did It Work?”");
    expect(formatCitation({ ...article, shortTitle: "Why Now!" }, "short")).toBe(
      "Smith, “Why Now!”",
    );
    expect(formatCitation(article, "short", "p. 12")).toBe(
      "Smith, “Did It Work?” p. 12.",
    );
  });
  it("preserves supplied page and chapter locator prefixes in short notes", () => {
    expect(formatCitation(book, "short", "p. 12")).toBe(
      "Yu, Interior Chinatown, p. 12.",
    );
    expect(formatCitation(book, "short", "pp. 12–14")).toBe(
      "Yu, Interior Chinatown, pp. 12–14.",
    );
    expect(formatCitation(book, "short", "ch. 3")).toBe(
      "Yu, Interior Chinatown, ch. 3.",
    );
  });
  it("uses the untitled-source placeholder in shortened notes", () => {
    expect(formatCitation({ id: "u", kind: "book", title: "", authors: [] }, "short")).toBe("[Untitled source].");
    expect(formatCitation({ id: "u", kind: "book", title: "", authors: [] }, "short", "12")).toBe("[Untitled source], 12.");
    expect(formatCitation({ id: "uj", kind: "journal", title: "", authors: [] }, "short")).toBe("“[Untitled source].”");
  });
  it("uses Chicago short author forms for two authors and et al.", () => {
    expect(formatCitation({ ...book, authors: ["Yu", "Lee"] }, "short")).toMatch(/^Yu and Lee, /);
    expect(formatCitation({ ...book, authors: ["Yu", "Lee", "Kim"] }, "short")).toMatch(/^Yu et al\., /);
  });
});
describe("name suffixes (Chicago 18)", () => {
  const jr: Source = {
    id: "jr",
    kind: "book",
    title: "Title",
    authors: ["John Q. Smith"],
    creators: [{ role: "author", given: "John Q.", family: "Smith", suffix: "Jr." }],
    publisher: "Press",
    year: "2020",
  };
  const plain: Source = { ...jr, id: "pl", creators: [{ role: "author", given: "John Quincy", family: "Smith" }] };
  it("appends the suffix in note form and inverts it in the bibliography", () => {
    expect(formatCitation(jr, "full", "5")).toContain("John Q. Smith Jr.");
    expect(formatCitation(jr, "bibliography")).toBe("Smith, John Q., Jr. Title. Press, 2020.");
    expect(formatCitation(jr, "short", "5")).toBe("Smith, Title, 5.");
  });
  it("ends a bibliography author block that already ends in a period with a single period", () => {
    const initial: Source = { ...jr, id: "iq", creators: [{ role: "author", given: "John Q.", family: "Smith" }] };
    expect(formatCitation(initial, "bibliography")).toBe("Smith, John Q. Title. Press, 2020.");
    expect(formatCitation(initial, "full", "5")).toBe("John Q. Smith, Title (Press, 2020), 5.");
  });
  it("formats names not ending in a period exactly as before", () => {
    expect(formatCitation(plain, "full", "5")).toBe("John Quincy Smith, Title (Press, 2020), 5.");
    expect(formatCitation(plain, "short", "5")).toBe("Smith, Title, 5.");
    expect(formatCitation(plain, "bibliography")).toBe("Smith, John Quincy. Title. Press, 2020.");
  });
});
describe("MY34c: editor-only books, publishedDate", () => {
  const edited: Source = {
    id: "e",
    kind: "book",
    title: "Edited Volume",
    authors: [],
    creators: [{ role: "editor", given: "Jane", family: "Smith" }],
    publisher: "Press",
    year: "2020",
  };
  it("prints the editor first for a book with an editor and no author", () => {
    expect(formatCitation(edited, "full", "5")).toBe("Jane Smith, ed., Edited Volume (Press, 2020), 5.");
    expect(formatCitation(edited, "short", "5")).toBe("Smith, Edited Volume, 5.");
    expect(formatCitation(edited, "bibliography")).toBe("Smith, Jane, ed. Edited Volume. Press, 2020.");
  });
  it("uses eds. for two editors of a book with no author", () => {
    const two: Source = { ...edited, creators: [{ role: "editor", given: "Jane", family: "Smith" }, { role: "editor", given: "John", family: "Doe" }] };
    expect(formatCitation(two, "full", "5")).toBe("Jane Smith and John Doe, eds., Edited Volume (Press, 2020), 5.");
  });
  it("prints publishedDate when the plain year is empty", () => {
    const article: Source = { id: "pd", kind: "journal", title: "Article", authors: ["Jane Smith"], journal: "Journal", publishedDate: "2025-03-04" };
    expect(formatCitation(article, "full")).toBe("Jane Smith, “Article,” Journal (2025).");
    const bookPd: Source = { ...book, year: "", publishedDate: "2020-05-01" };
    expect(formatCitation(bookPd, "full", "45")).toBe("Charles Yu, Interior Chinatown (Pantheon Books, 2020), 45.");
    const site: Source = { id: "wpd", kind: "website", title: "A Page", authors: ["Jane Doe"], website: "Example", publishedDate: "2025-03-04", url: "https://example.org/page" };
    expect(formatCitation(site, "full")).toBe("Jane Doe, “A Page,” Example, March 4, 2025, https://example.org/page.");
  });
  it("prints the full date of an imported web page, not its year alone", () => {
    const [csl] = parseCslJson(JSON.stringify([{ id: "w", type: "webpage", title: "A Page", "container-title": "Site", issued: { "date-parts": [[2019, 5, 6]] } }]), []).sources;
    const [bib] = parseBibtex("@online{k, title = {A Page}, organization = {Site}, date = {2019-05-06}}", []).sources;
    expect(formatCitation({ id: "w", ...csl }, "full")).toBe("“A Page,” Site, May 6, 2019.");
    expect(formatCitation({ id: "b", ...bib }, "full")).toContain("May 6, 2019");
    const page: Source = { id: "w", kind: "website", title: "A Page", authors: [], website: "Site", year: "2019", publishedDate: "2019-05" };
    expect(formatCitation(page, "full")).toBe("“A Page,” Site, May 2019.");
    // A year typed over the imported date wins.
    expect(formatCitation({ ...page, year: "2020", publishedDate: "2019-05-06" }, "full")).toBe("“A Page,” Site, 2020.");
  });
  it("keeps the plain year of a web page whose imported date is not a calendar date", () => {
    const [bib] = parseBibtex("@online{k, title={A Page}, organization={Site}, date={2019-21}}", []).sources;
    expect(formatCitation({ id: "b", ...bib }, "full")).toBe("“A Page,” Site, 2019.");
    for (const parts of [[2019, 21], [2019, 0, 0], [2019, 2, 31]]) {
      const [csl] = parseCslJson(JSON.stringify([{ id: "w", type: "webpage", title: "A Page", "container-title": "Site", issued: { "date-parts": [parts] } }]), []).sources;
      expect(formatCitation({ id: "w", ...csl }, "full")).toBe("“A Page,” Site, 2019.");
    }
  });
  it("prints no space typed after the site name of a web page", () => {
    const page: Source = { id: "s", kind: "website", title: "T", authors: ["Jane Doe"], website: "Site ", year: "2020 " };
    expect(formatCitation(page, "full")).toBe("Jane Doe, “T,” Site, 2020.");
    expect(formatCitation(page, "bibliography")).toBe("Doe, Jane. “T.” Site, 2020.");
    expect(formatCitation({ ...page, website: " " }, "full")).toBe("Jane Doe, “T,” 2020.");
  });
  it("prints no space typed after a year, after the boxes beside it, or after the page", () => {
    const spaced: Source = { id: "s", kind: "book", title: "T", authors: ["Jane Doe"], publisher: "P ", year: "2020 " };
    expect(formatCitation(spaced, "full", "45 ")).toBe("Jane Doe, T (P, 2020), 45.");
    expect(formatCitation({ ...spaced, year: " ", publishedDate: "2019-01-01" }, "full")).toBe("Jane Doe, T (P, 2019).");
    const article: Source = { ...spaced, kind: "journal", journal: "J ", volume: "12 ", issue: "3 " };
    expect(formatCitation(article, "full", " ")).toBe("Jane Doe, “T,” J 12, no. 3 (2020).");
    const page: Source = { ...spaced, kind: "website", website: "Site", accessed: " " };
    expect(formatCitation(page, "full")).toBe("Jane Doe, “T,” Site, 2020.");
    expect(formatCitation({ ...page, year: " ", publishedDate: "2019-01-01" }, "full")).toBe("Jane Doe, “T,” Site, January 1, 2019.");
  });
  it("files an editor-only book under its editor in bibliography order, not its title", () => {
    const zimmer: Source = { id: "ed-zimmer", kind: "book", title: "Alpha", authors: [], creators: [{ role: "editor", given: "Zed", family: "Zimmer" }], publisher: "P", year: "2020" };
    const adams: Source = { id: "ed-adams", kind: "book", title: "Mid", authors: [], creators: [{ role: "editor", given: "Abe", family: "Adams" }], publisher: "P", year: "2020" };
    const anon: Source = { id: "author-anon", kind: "book", title: "Zulu", authors: ["Ann Anon"], publisher: "P", year: "2020" };
    expect(bibliography({ sources: [zimmer, adams, anon], notes: [], footnotes: [] }).map((x) => x.id)).toEqual([
      "ed-adams",
      "author-anon",
      "ed-zimmer",
    ]);
  });
});

describe("MY34d: Chicago 18 punctuation and name fixes", () => {
  const site: Source = { id: "wnd", kind: "website", title: "W", authors: ["Jane Doe"], website: "Site", year: "n.d.", url: "https://e.org" };
  const noAuthorSite: Source = { id: "wna", kind: "website", title: "Pg", authors: [], website: "W", accessed: "2024-01-02", url: "https://e.org" };
  const twoAuthors: Source = { id: "two", kind: "book", title: "Title", authors: ["Jane Smith", "John Doe"], publisher: "Press", year: "2020" };
  const twoEditors: Source = { id: "two-ed", kind: "book", title: "Title", authors: [], creators: [{ role: "editor", given: "Jane", family: "Smith" }, { role: "editor", given: "John", family: "Doe" }], publisher: "Press", year: "2020" };
  const authorAndEditor: Source = { id: "ae", kind: "book", title: "Title", authors: ["Jane Author"], creators: [{ role: "editor", given: "John", family: "Editor" }], publisher: "Press", year: "2020" };

  it("does not add a second full stop after n.d. in a website bibliography entry", () => {
    expect(formatCitation(site, "bibliography")).toBe("Doe, Jane. “W.” Site, n.d. https://e.org.");
  });
  it("moves punctuation inside the quote for a website with no author, starting at the first title", () => {
    expect(formatCitation(noAuthorSite, "full", "")).toBe("“Pg,” W, accessed January 2, 2024, https://e.org.");
    expect(formatCitation(noAuthorSite, "bibliography")).toBe("W. “Pg.” Accessed January 2, 2024. https://e.org.");
  });
  it("puts a comma before 'and' in a bibliography entry with two names, but not in notes", () => {
    expect(formatCitation(twoAuthors, "bibliography")).toBe("Smith, Jane, and John Doe. Title. Press, 2020.");
    expect(formatCitation(twoAuthors, "full", "5")).toBe("Jane Smith and John Doe, Title (Press, 2020), 5.");
    expect(formatCitation(twoEditors, "bibliography")).toBe("Smith, Jane, and John Doe, eds. Title. Press, 2020.");
  });
  it("prints the editor for a book with both an author and an editor", () => {
    expect(formatCitation(authorAndEditor, "full", "5")).toBe("Jane Author, Title, ed. John Editor (Press, 2020), 5.");
    expect(formatCitation(authorAndEditor, "bibliography")).toBe("Author, Jane. Title. Edited by John Editor. Press, 2020.");
    expect(formatCitation(authorAndEditor, "short", "5")).toBe("Author, Title, 5.");
  });
});

describe("MY34d repair: editors, quotes, n.d. URLs, serial comma", () => {
  it("prints ed. (not eds.) for an author with two editors in a note", () => {
    const s: Source = { id: "ae2", kind: "book", title: "T", authors: ["Jane Author"], creators: [{ role: "editor", given: "J", family: "E" }, { role: "editor", given: "K", family: "F" }], publisher: "P", year: "2020" };
    expect(formatCitation(s, "full", "5")).toBe("Jane Author, T, ed. J E and K F (P, 2020), 5.");
    expect(formatCitation(s, "bibliography")).toBe("Author, Jane. T. Edited by J E and K F. P, 2020.");
  });
  it("moves punctuation inside the quote for a journal article with no author", () => {
    const s: Source = { id: "jna", kind: "journal", title: "Art", authors: [], journal: "J", volume: "1", year: "2020", pages: "1-2" };
    expect(formatCitation(s, "full", "5")).toBe("“Art,” J 1 (2020): 5.");
    expect(formatCitation(s, "bibliography")).toBe("“Art.” J 1 (2020): 1\u20132.");
  });
  it("drops the comma or full stop after a quoted title ending in ? or !", () => {
    const noAuthor: Source = { id: "wq", kind: "website", title: "Why?", authors: [], website: "W", url: "https://e.org" };
    expect(formatCitation(noAuthor, "full")).toBe("“Why?” W, https://e.org.");
    expect(formatCitation(noAuthor, "bibliography")).toBe("W. “Why?” https://e.org.");
    const journal: Source = { id: "jq", kind: "journal", title: "Why?", authors: ["Jane Smith"], journal: "J", year: "2020" };
    expect(formatCitation(journal, "full")).toBe("Jane Smith, “Why?” J (2020).");
  });
  it("does not add a second full stop after n.d. before a URL for a book", () => {
    const s: Source = { id: "bnd", kind: "book", title: "Book", authors: ["Ann Bee"], publisher: "P", year: "n.d.", url: "https://e.org" };
    expect(formatCitation(s, "bibliography")).toBe("Bee, Ann. Book. P, n.d. https://e.org.");
  });
  it("puts a comma before 'and' for two authors in a chapter bibliography, not in its note", () => {
    const ch: Source = { id: "ch", kind: "chapter", title: "Ch", authors: ["Ann One", "Bob Two"], container: "Book", creators: [{ role: "editor", given: "E", family: "Ed" }], publisher: "P", year: "2020" };
    expect(formatCitation(ch, "bibliography")).toBe("One, Ann, and Bob Two. “Ch.” In Book, edited by E Ed. P, 2020.");
    expect(formatCitation(ch, "full", "5")).toBe("Ann One and Bob Two, “Ch,” in Book, ed. E Ed (P, 2020), 5.");
  });
});

describe("MY34e: no empty slots", () => {
  const bare: Source = { id: "bare", kind: "book", title: "T", authors: ["Jane Author"], publisher: "", year: "" };
  const bareEd: Source = { ...bare, id: "bare-ed", authors: [], creators: [{ role: "editor", given: "J", family: "E" }] };
  const onlyYear: Source = { ...bare, id: "only-y", year: "2020" };
  const noSite: Source = { id: "ns", kind: "website", title: "W", authors: [], url: "https://e.org" };
  it("prints no empty parentheses or stray full stop for a book with neither publisher nor year", () => {
    expect(formatCitation(bareEd, "full", "5")).toBe("J E, ed., T, 5.");
    expect(formatCitation({ ...bareEd, creators: undefined, authors: ["Jane Author"] }, "full", "5")).toBe("Jane Author, T, 5.");
    expect(formatCitation(bareEd, "bibliography")).toBe("E, J, ed. T.");
    expect(formatCitation(bare, "full", "5")).toBe("Jane Author, T, 5.");
    expect(formatCitation(bare, "bibliography")).toBe("Author, Jane. T.");
    const edited: Source = { ...bare, authors: ["Jane Author"], creators: [{ role: "editor", given: "J", family: "E" }] };
    expect(formatCitation(edited, "full", "5")).toBe("Jane Author, T, ed. J E, 5.");
    expect(formatCitation(edited, "bibliography")).toBe("Author, Jane. T. Edited by J E.");
  });
  it("keeps parentheses for a book with only a year", () => {
    expect(formatCitation(onlyYear, "full", "5")).toBe("Jane Author, T (2020), 5.");
  });
  it("prints no empty comma slot for a website with no site name, date or access date", () => {
    expect(formatCitation(noSite, "full")).toBe("“W,” https://e.org.");
    expect(formatCitation(noSite, "bibliography")).toBe("“W.” https://e.org.");
  });
});

describe("MY34f: ? or ! titles, bare website titles, access date sentence", () => {
  it("puts the full stop inside the quotes for a bare website title with no URL", () => {
    const s: Source = { id: "bw", kind: "website", title: "W", authors: ["A B"] };
    expect(formatCitation(s, "full")).toBe("A B, “W.”");
    expect(formatCitation(s, "bibliography")).toBe("B, A. “W.”");
  });
  it("prints the access date as its own capitalised sentence in a website bibliography entry", () => {
    const withSite: Source = { id: "as", kind: "website", title: "W", authors: ["Jane Doe"], website: "Site", accessed: "2024-01-02", url: "https://e.org" };
    expect(formatCitation(withSite, "bibliography")).toBe("Doe, Jane. “W.” Site. Accessed January 2, 2024. https://e.org.");
    const noSite: Source = { ...withSite, website: "" };
    expect(formatCitation(noSite, "bibliography")).toBe("Doe, Jane. “W.” Accessed January 2, 2024. https://e.org.");
    expect(formatCitation(withSite, "full")).toBe("Jane Doe, “W,” Site, accessed January 2, 2024, https://e.org.");
  });
});

describe("MY34f repair: site name ending in punctuation before Accessed", () => {
  it("adds only a space when the site name already ends in a full stop, question mark or exclamation mark", () => {
    const base: Source = { id: "sp", kind: "website", title: "W", authors: ["A B"], accessed: "2024-05-06", url: "https://e.org" };
    expect(formatCitation({ ...base, website: "Example Inc." }, "bibliography")).toBe("B, A. “W.” Example Inc. Accessed May 6, 2024. https://e.org.");
    expect(formatCitation({ ...base, website: "Why?" }, "bibliography")).toBe("B, A. “W.” Why? Accessed May 6, 2024. https://e.org.");
    expect(formatCitation({ ...base, website: "Example Inc" }, "bibliography")).toBe("B, A. “W.” Example Inc. Accessed May 6, 2024. https://e.org.");
  });
});

describe("MY34g: manual placeholders print the same in the bibliography export and on the page", () => {
  const atlas: Source = { id: "atlas", kind: "journal", title: "Atlas of Tides", authors: ["Ana Brook"], year: "2019" };
  it("keeps the manual bibliography placeholder without a trailing full stop in the export text", () => {
    const [item] = bibliography({ sources: [atlas], notes: [], footnotes: [] });
    expect(item.text).toBe("[Manual bibliography entry required: Atlas of Tides]");
    expect(item.parts.map((p) => p.text).join("")).toBe("[Manual bibliography entry required: Atlas of Tides]");
  });
  it("keeps the manual full note placeholder, and the unchanged short note", () => {
    expect(formatCitation(atlas, "full")).toBe("[Manual note required: Atlas of Tides]");
    expect(formatCitation(atlas, "short")).toBe("Brook, “Atlas of Tides.”");
  });
});

describe("an Other source in a container: the corrected year prints", () => {
  const filed: Source = { id: "o", kind: "other", title: "T", authors: ["Amy Lee"], container: "Box", year: "2019", publishedDate: "2019-05-06" };
  it("keeps the imported full date for the same year and drops it for another", () => {
    expect(formatCitation(filed, "full")).toBe("Amy Lee, “T,” Box, May 6, 2019.");
    expect(formatCitation({ ...filed, year: "2025" }, "full")).toBe("Amy Lee, “T,” Box, 2025.");
    expect(formatCitation({ ...filed, year: "2025" }, "bibliography")).toBe("Lee, Amy. “T.” Box, 2025.");
  });
});

describe("a range of years in the Year box", () => {
  const set = { id: "s", title: "T", authors: ["Amy Lee"], publisher: "P", institution: "U", genre: "PhD diss.", year: "2019–2022" };
  it("prints for a book, thesis, report and film as typed, with a dash or a hyphen", () => {
    expect(formatCitation({ ...set, kind: "book" }, "bibliography")).toBe("Lee, Amy. T. P, 2019–2022.");
    expect(formatCitation({ ...set, kind: "thesis" }, "full")).toBe("Amy Lee, “T” (PhD diss., U, 2019–2022).");
    expect(formatCitation({ ...set, kind: "report" }, "full")).toBe("Amy Lee, T (P, 2019–2022).");
    const film: Source = { ...set, kind: "media", medium: "film", creators: [{ role: "director", given: "Bo", family: "Ray" }] };
    expect(formatCitation(film, "full")).toBe("Bo Ray, dir., T (P, 2019–2022).");
    expect(formatCitation({ ...set, kind: "report", year: "2019-2022" }, "full")).toBe("Amy Lee, T (P, 2019-2022).");
  });
});

describe("a video's Length typed as a clock", () => {
  const video: Source = { id: "v", kind: "media", medium: "video", title: "Ice", authors: ["Amy Lee"], eventDate: "2022-03-04" };
  const full = (duration: string) => formatCitation({ ...video, duration }, "full");
  it("prints in minutes and seconds, as the words do", () => {
    expect(full("37:58")).toBe("Amy Lee, “Ice,” March 4, 2022, 37 min., 58 sec.");
    expect(full("9:05")).toBe(full("9 min., 5 sec."));
    expect(full("1:02:03")).toBe("Amy Lee, “Ice,” March 4, 2022, 62 min., 3 sec.");
    expect(full("0:45")).toBe("Amy Lee, “Ice,” March 4, 2022, 45 sec.");
    expect(formatCitation({ ...video, duration: "37:58" }, "bibliography")).toBe("Lee, Amy. “Ice.” March 4, 2022. Video, 37 min., 58 sec.");
    expect(formatCitation({ ...video, duration: "37:58" }, "short")).toBe("Lee, “Ice.”");
  });
  it("still asks for a note by hand when the text is neither", () => {
    for (const duration of ["37.58", "37:75", "1:75:00", "about 40 minutes"]) expect(full(duration)).toBe("[Manual note required: Ice]");
  });
});

describe("a journal box the writer emptied", () => {
  const s: Source = { id: "j", kind: "journal", title: "T", authors: ["Amy Lee"], container: "Nature", year: "2020" };
  it("prints no name kept from the import, and a record that holds only the container still prints it", () => {
    expect(formatCitation(s, "bibliography")).toContain("Nature");
    expect(formatCitation({ ...s, journal: "" }, "bibliography")).not.toContain("Nature");
  });
});
