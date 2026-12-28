import { afterEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  FetchFailure,
  lookupIdentifier,
  mapCrossref,
  mapOpenLibrary,
  parseHtmlMetadata,
  parseIdentifier,
} from "./lookup";
import { isValidIsbn, normalizeDoi } from "./identifiers";
import { formatCitation, bibliography } from "./citations";
import type { Source } from "./types";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

const crossrefFixture = {
  status: "ok",
  message: {
    type: "journal-article",
    DOI: "10.1234/example",
    URL: "https://doi.org/10.1234/example",
    title: ["Narrative Structure in Practice"],
    "container-title": ["Journal of Examples"],
    author: [
      { given: "Jane", family: "Smith" },
      { given: "Omar", family: "Reyes" },
    ],
    volume: "12",
    issue: "3",
    page: "45-67",
    issued: { "date-parts": [[2024, 5, 2]] },
  },
};

const openLibraryFixture = {
  "ISBN:9780593321041": {
    title: "Interior Chinatown",
    subtitle: "A Novel",
    authors: [{ name: "Charles Yu", url: "https://openlibrary.org/a" }],
    publishers: [{ name: "Pantheon Books" }],
    publish_date: "March 2020",
  },
};

const page = `<!doctype html><html><head>
<title>Fallback &amp; Title</title>
<meta name="citation_title" content="Waiting for the Harbor &amp; Other Stories">
<meta name="citation_author" content="Reyes, Omar">
<meta name="citation_author" content="Ada Lovelace">
<meta property="og:site_name" content="Harbor Journal">
<meta name="citation_publication_date" content="2025/03/04">
<meta name="citation_doi" content="10.5555/page-doi">
</head><body></body></html>`;

describe("identifier parsing", () => {
  it("strips DOI URL and doi: prefixes", () => {
    expect(normalizeDoi("https://doi.org/10.1234/abc")).toBe("10.1234/abc");
    expect(normalizeDoi("doi:10.1234/abc")).toBe("10.1234/abc");
    expect(normalizeDoi(" 10.1234/abc ")).toBe("10.1234/abc");
    expect(normalizeDoi("https://example.com/10.1234/abc")).toBeNull();
  });

  it("validates ISBN-10 and ISBN-13 checksums", () => {
    expect(isValidIsbn("0-306-40615-2")).toBe(true);
    expect(isValidIsbn("978-0-306-40615-7")).toBe(true);
    expect(isValidIsbn("0-306-40615-3")).toBe(false);
    expect(isValidIsbn("978-0-306-40615-8")).toBe(false);
  });

  it("parses each identifier kind and rejects everything else", () => {
    expect(parseIdentifier("doi:10.1234/abc")).toEqual({
      kind: "doi",
      doi: "10.1234/abc",
    });
    expect(parseIdentifier("ISBN 978-0-306-40615-7")).toEqual({
      kind: "isbn",
      isbn: "9780306406157",
    });
    expect(parseIdentifier("https://example.org/post")).toEqual({
      kind: "url",
      url: "https://example.org/post",
    });
    expect(() => parseIdentifier("   ")).toThrow(
      "Enter a DOI, ISBN, or web address",
    );
    expect(() => parseIdentifier("example.com")).toThrow(
      "Enter a DOI, ISBN, or web address",
    );
    expect(() => parseIdentifier("ftp://example.com")).toThrow(
      "Enter a DOI, ISBN, or web address",
    );
    expect(() => parseIdentifier("978-0-306-40615-8")).toThrow(
      "doesn't check out",
    );
  });
});

describe("Crossref mapping", () => {
  it("maps a journal article and formats it without throwing", () => {
    const draft = mapCrossref(crossrefFixture, "10.1234/example");
    expect(draft).toMatchObject({
      kind: "journal",
      title: "Narrative Structure in Practice",
      authors: ["Jane Smith", "Omar Reyes"],
      journal: "Journal of Examples",
      volume: "12",
      issue: "3",
      pages: "45–67",
      year: "2024",
      doi: "10.1234/example",
    });
    expect(draft.url).toBeUndefined();
    const source: Source = { id: "x", ...draft };
    expect(formatCitation(source, "full", "50")).toContain("Jane Smith");
    expect(formatCitation(source, "bibliography")).toContain(": 45–67.");
  });

  it("maps books and website-like records", () => {
    const book = mapCrossref(
      { message: { type: "monograph", title: ["Book"], publisher: "Press" } },
      "10.1/b",
    );
    expect(book.kind).toBe("book");
    const web = mapCrossref(
      {
        message: {
          type: "posted-content",
          title: ["Report"],
          issued: { "date-parts": [[2023, 1, 9]] },
          publisher: "Agency",
        },
      },
      "10.1/w",
    );
    expect(web).toMatchObject({ kind: "website", year: "2023-01-09" });
  });

  it("files chapters, proceedings papers, articles with article numbers, theses and reports (CH-17)", () => {
    const chapter = mapCrossref(
      { message: { type: "book-chapter", title: ["Tides"], "container-title": ["Sea Essays"], publisher: "Press",
        author: [{ given: "Al", family: "Doe" }], editor: [{ given: "Bo", family: "Ray" }], issued: { "date-parts": [[2020]] } } },
      "10.1/c",
    );
    expect(chapter).toMatchObject({ kind: "chapter", container: "Sea Essays", authors: ["Al Doe"], year: "2020" });
    expect(chapter.creators).toEqual([{ role: "editor", given: "Bo", family: "Ray" }]);
    const paper = mapCrossref(
      { message: { type: "proceedings-article", title: ["Fast Tides"], "container-title": ["Proceedings of Tides"], event: { name: "Tide Conference" } } },
      "10.1/p",
    );
    expect(paper).toMatchObject({ kind: "conference", container: "Proceedings of Tides", event: "Tide Conference" });
    const article = mapCrossref(
      { message: { type: "journal-article", title: ["Eels"], "container-title": ["Fish Journal"], "article-number": "e0457" } },
      "10.1/a",
    );
    expect(article).toMatchObject({ kind: "journal", articleNumber: "e0457" });
    const thesis = mapCrossref(
      { message: { type: "dissertation", title: ["Waves"], institution: [{ name: "State University" }], publisher: "Other" } },
      "10.1/t",
    );
    expect(thesis).toMatchObject({ kind: "thesis", institution: "State University" });
    expect(thesis.genre).toBeUndefined();
    const doctoral = mapCrossref(
      { message: { type: "dissertation", title: ["Doctoral dissertation on Waves"], publisher: "State University" } },
      "10.1/t2",
    );
    expect(doctoral).toMatchObject({ kind: "thesis", genre: "PhD diss.", institution: "State University" });
    const report = mapCrossref(
      { message: { type: "report", title: ["Water"], publisher: "Hydro Lab", "report-number": "21-04" } },
      "10.1/r",
    );
    expect(report).toMatchObject({ kind: "report", reportNumber: "21-04" });
  });

  it("reports a missing record", () => {
    expect(() => mapCrossref(null, "10.1/x")).toThrow(
      "No match found for that DOI",
    );
  });
});

describe("Open Library mapping", () => {
  it("maps title, subtitle, author, publisher, year, and ISBN", () => {
    const draft = mapOpenLibrary(openLibraryFixture, "9780593321041");
    expect(draft).toEqual({
      kind: "book",
      title: "Interior Chinatown: A Novel",
      authors: ["Charles Yu"],
      publisher: "Pantheon Books",
      year: "2020",
      isbn: "9780593321041",
    });
    const source: Source = { id: "b", ...draft };
    expect(formatCitation(source, "bibliography")).toBe(
      "Yu, Charles. Interior Chinatown: A Novel. Pantheon Books, 2020.",
    );
  });

  it("reports an ISBN with no record", () => {
    expect(() => mapOpenLibrary({}, "9780593321041")).toThrow(
      "No match found for that ISBN",
    );
  });
});

describe("HTML metadata parsing", () => {
  it("prefers citation tags, decodes entities, and reads a journal name", () => {
    const draft = parseHtmlMetadata(
      page.replace(
        "</head>",
        '<meta name="citation_journal_title" content="Harbor Review"></head>',
      ),
      "https://example.org/a",
    );
    expect(draft).toMatchObject({
      kind: "journal",
      title: "Waiting for the Harbor & Other Stories",
      authors: ["Omar Reyes", "Ada Lovelace"],
      journal: "Harbor Review",
      year: "2025",
      doi: "10.5555/page-doi",
    });
  });

  it("falls back to Open Graph and the title tag for websites", () => {
    const draft = parseHtmlMetadata(
      "<html><head><title>Fallback &amp; Title</title>" +
        '<meta property="og:title" content="Social Title">' +
        '<meta property="og:site_name" content="Harbor Journal">' +
        '<meta property="article:author" content="https://example.org/u">' +
        '<meta property="article:author" content="Ada Lovelace">' +
        "</head></html>",
      "https://www.example.org/post",
    );
    expect(draft).toMatchObject({
      kind: "website",
      title: "Social Title",
      authors: ["Ada Lovelace"],
      website: "Harbor Journal",
      url: "https://www.example.org/post",
    });
    const fallback = parseHtmlMetadata(
      "<title>Fallback &amp; Title</title>",
      "https://www.example.org/post",
    );
    expect(fallback.title).toBe("Fallback & Title");
    expect(fallback.website).toBe("example.org");
  });

  it("formats a parsed website through the Chicago helpers", () => {
    const draft = parseHtmlMetadata(page, "https://example.org/a");
    const source: Source = {
      id: "p",
      ...draft,
      kind: "website",
      accessed: "2026-10-16",
    };
    expect(formatCitation(source, "full")).toContain("March 4, 2025");
    expect(
      bibliography({ sources: [source], notes: [], footnotes: [] }),
    ).toHaveLength(1);
  });
});

describe("a page's author with a suffix and no comma", () => {
  it("is listed under the family name, not under the suffix", () => {
    const draft = parseHtmlMetadata('<title>T</title><meta name="citation_author" content="John Smith Jr."><meta name="citation_author" content="García Márquez, Gabriel">', "https://example.org/a");
    expect(draft.creators?.[0]).toEqual({ role: "author", given: "John", family: "Smith", suffix: "Jr." });
    expect(draft.authors[0]).toBe("John Smith Jr.");
    expect(formatCitation({ id: "x", ...draft }, "bibliography")).toMatch(/^Smith, John, Jr\., and Gabriel García Márquez\./);
    expect(formatCitation({ id: "x", ...draft }, "short")).toMatch(/^Smith and García Márquez,/);
  });
});

describe("lookupIdentifier with injected fetch", () => {
  it("uses the DOI from a web page and labels the provider", async () => {
    const seen: string[] = [];
    const result = await lookupIdentifier("https://example.org/a", {
      today: "2026-10-16",
      fetchText: async (url) => {
        seen.push(url);
        if (url.startsWith("https://api.crossref.org/"))
          return JSON.stringify(crossrefFixture);
        return page;
      },
    });
    expect(seen).toEqual([
      "https://example.org/a",
      "https://api.crossref.org/works/10.5555/page-doi",
    ]);
    expect(result.provider).toBe("Crossref");
    expect(result.source.lookupNote).toBe("Found on Crossref");
    expect(result.html).toBe(page);
  });

  it("maps an ISBN through Open Library and reports a Crossref miss", async () => {
    const isbn = await lookupIdentifier("978-0-593-32104-1", {
      fetchText: async (url) => {
        expect(url).toContain("bibkeys=ISBN:9780593321041");
        return JSON.stringify(openLibraryFixture);
      },
    });
    expect(isbn.source.title).toBe("Interior Chinatown: A Novel");
    await expect(
      lookupIdentifier("10.1234/missing", {
        fetchText: async () => {
          throw new FetchFailure("HTTP 404", 404);
        },
      }),
    ).rejects.toThrow("No match found for that DOI");
  });

  it("sets the access date for websites and explains browser blocks", async () => {
    const result = await lookupIdentifier("https://example.org/plain", {
      today: "2026-10-16",
      fetchText: async () => "<title>Plain</title>",
    });
    expect(result.source).toMatchObject({
      kind: "website",
      title: "Plain",
      accessed: "2026-10-16",
    });
    expect(result.html).toBe("<title>Plain</title>");
    await expect(
      lookupIdentifier("https://example.org/blocked", {
        fetchText: async () => {
          throw new TypeError("Failed to fetch");
        },
      }),
    ).rejects.toThrow("This site can't be read from the browser preview");
  });

  it("returns the fetched HTML beside the draft of a web address", async () => {
    const result = await lookupIdentifier("https://example.org/page", {
      today: "2026-10-16",
      fetchText: async () => page,
    });
    expect(result.source.title).toBe("Waiting for the Harbor & Other Stories");
    expect(result.html).toBe(page);
  });
});

describe("PubMed and PMC lookup", () => {
  const pmid = "33301246";
  const summaryUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${pmid}&retmode=json`;
  const pmcUrl =
    "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pmc&id=7745181&retmode=json";
  const summary = (
    id = pmid,
    articleids: { idtype: string; value: string }[] = [],
  ) =>
    JSON.stringify({
      result: {
        uids: [id],
        [id]: {
          uid: id,
          pubdate: "2021 Jan",
          fulljournalname: "Journal of Examples",
          title: "A PubMed example article",
          authors: [{ name: "Jane Smith" }, { name: "Omar Reyes" }],
          volume: "12",
          issue: "3",
          pages: "45-67",
          articleids,
        },
      },
    });

  it("requires a PMID prefix for a one-to-nine-digit identifier", () => {
    expect(parseIdentifier("PMID: 33301246")).toEqual({
      kind: "pmid",
      pmid,
    });
    expect(() => parseIdentifier(pmid)).toThrow(
      "Enter a DOI, ISBN, or web address",
    );
    expect(() => parseIdentifier("PMID: 1234567890")).toThrow(
      "Enter a DOI, ISBN, or web address",
    );
  });

  it.each([
    `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
    `https://pubmed.ncbi.nlm.nih.gov/${pmid}`,
    `PMID: ${pmid}`,
    `pmid ${pmid}`,
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC7745181/",
  ])("resolves %s through NCBI before Crossref", async (input) => {
    const seen: string[] = [];
    const isPmc = input.includes("PMC7745181");
    const result = await lookupIdentifier(input, {
      fetchText: async (url) => {
        seen.push(url);
        if (url.startsWith("https://eutils.ncbi.nlm.nih.gov/"))
          return summary(isPmc ? "7745181" : pmid, [
            { idtype: "doi", value: "10.1234/example" },
          ]);
        if (url.startsWith("https://api.crossref.org/"))
          return JSON.stringify(crossrefFixture);
        throw new Error(`Unexpected request: ${url}`);
      },
    });

    expect(seen).toEqual([
      isPmc ? pmcUrl : summaryUrl,
      "https://api.crossref.org/works/10.1234/example",
    ]);
    expect(result.provider).toBe("Crossref");
    expect(result.source.doi).toBe("10.1234/example");
  });

  it("maps a summary without a DOI to a journal draft", async () => {
    const result = await lookupIdentifier(`PMID:${pmid}`, {
      today: "2026-11-11",
      fetchText: async () => summary(),
    });

    expect(result.provider).toBe("PubMed");
    expect(result.source).toMatchObject({
      kind: "journal",
      title: "A PubMed example article",
      authors: ["Jane Smith", "Omar Reyes"],
      journal: "Journal of Examples",
      volume: "12",
      issue: "3",
      pages: "45–67",
      year: "2021",
      lookupNote: "Found on PubMed",
    });
  });

  it("falls back to the web page when a PubMed summary request fails", async () => {
    const seen: string[] = [];
    const input = `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`;
    const result = await lookupIdentifier(input, {
      fetchText: async (url) => {
        seen.push(url);
        if (url.startsWith("https://eutils.ncbi.nlm.nih.gov/"))
          throw new FetchFailure("NCBI unavailable", 503);
        return "<html><head><title>Fallback article</title></head></html>";
      },
    });

    expect(seen).toEqual([summaryUrl, input]);
    expect(result.provider).toBe("pubmed.ncbi.nlm.nih.gov");
    expect(result.source).toMatchObject({
      kind: "website",
      title: "Fallback article",
      url: input,
    });
  });
});

describe("lookup in the browser version", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  const web = () => {
    vi.stubEnv("VITE_FOLIO_HOME", "web");
    vi.resetModules();
    return import("./lookup");
  };
  /** The hosts the page may ask, read from the rules it is served with. */
  const allowed = /connect-src 'self' ([^;]*)/.exec(readFileSync("web/public/_headers", "utf8"))![1].split(" ")
    // Google Drive's is for the writer's own copies (src/drive), not for a lookup.
    .filter((host) => host !== "https://www.googleapis.com");

  it.each(["https://example.org/article", "https://pubmed.ncbi.nlm.nih.gov/?term=x"])(
    "asks nobody about %s and leads to manual entry", async (address) => {
      const { lookupIdentifier } = await web();
      const fetchText = vi.fn(async () => page);
      await expect(lookupIdentifier(address, { fetchText })).rejects.toThrow("choose Enter manually");
      expect(fetchText).not.toHaveBeenCalled();
    });

  it("asks only where the rules allow, also when PubMed does not answer", async () => {
    const { lookupIdentifier, FetchFailure } = await web();
    const seen: string[] = [];
    const down = async (url: string): Promise<string> => {
      seen.push(new URL(url).origin);
      throw new FetchFailure("down", 503);
    };
    for (const [input, service] of [
      ["10.1234/example", "Crossref"], ["https://doi.org/10.1234/example", "Crossref"], ["978-0-593-32104-1", "Open Library"],
      ["PMID: 33301246", "PubMed"], ["https://pubmed.ncbi.nlm.nih.gov/33301246/", "PubMed"],
      ["https://pmc.ncbi.nlm.nih.gov/articles/PMC7745181/", "PubMed"],
    ])
      await expect(lookupIdentifier(input, { fetchText: down }), input).rejects.toThrow(`Couldn't reach ${service}`);
    expect(seen).toHaveLength(6);
    expect(new Set(seen)).toEqual(new Set(allowed));
  });

  it("names the three services and no website in what it asks for and says", async () => {
    const { lookupPrivacy, lookupPrompt, lookupTakes } = await web();
    expect(lookupPrivacy).toContain("to Crossref, Open Library or PubMed.");
    expect([lookupPrivacy, lookupPrompt, ...lookupTakes].join(" ")).not.toMatch(/web ?(address|site)|preview/);
  });

  it("keeps web addresses everywhere else, and names PubMed there too", async () => {
    const { lookupPrivacy, lookupPrompt } = await import("./lookup");
    expect(lookupPrompt).toBe("Enter a DOI, ISBN, or web address");
    expect(lookupPrivacy).toContain("to Crossref, Open Library, PubMed or the website.");
  });
});

describe("a web page looked up in the Mac app", () => {
  afterEach(() => vi.unstubAllGlobals());
  /** What src-tauri/src/lookup.rs answers: the page's bytes as sent, and what the site says they are. */
  const served = async (contentType: string | null, bytes: Buffer) => {
    vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
    invoke.mockResolvedValue({ contentType, base64: bytes.toString("base64") });
    return (await lookupIdentifier("https://example.org/article")).source;
  };

  it("is read in its own letters, not only as UTF-8", async () => {
    const written = '<title>Les Années</title><meta name="author" content="José García">';
    const latin = await served("text/html; charset=ISO-8859-1", Buffer.from(written, "latin1"));
    expect([latin.title, latin.authors]).toEqual(["Les Années", ["José García"]]);
    // Only the page names its letters: windows-1251.
    const russian = Buffer.concat([Buffer.from('<meta charset="windows-1251"><title>'), Buffer.from([0xcc, 0xe8, 0xf0]), Buffer.from("</title>")]);
    expect((await served("text/html", russian)).title).toBe("Мир");
    // UTF-8 stays UTF-8, whatever the site calls it, and a name no browser knows is passed over.
    expect((await served('text/html; charset="ISO-8859-1"', Buffer.from(written))).title).toBe("Les Années");
    expect((await served("text/html; charset=nonsense", Buffer.from(written, "latin1"))).title).toBe("Les Années");
    expect((await served(null, Buffer.from(written, "latin1"))).title).toBe("Les Années");
  });
});
