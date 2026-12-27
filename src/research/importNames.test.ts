import { describe, expect, it } from "vitest";
import { formatApa } from "./apa/apaEngine";
import { apaInput } from "./apa/input";
import { parseBibtex } from "./bibtexImport";
import { citationParts, footnoteParts } from "./citations";
import { parseCslJson } from "./cslImport";
import { parseEndnoteXml } from "./endnoteImport";
import { parseEnw } from "./enwImport";
import { lookupIdentifier, parseHtmlMetadata } from "./lookup";
import { parseRis } from "./risImport";
import type { SourceDraft } from "./lookup";
import type { ResearchData, Source } from "./types";

const words = (parts: { text: string }[] | undefined) => (parts ?? []).map((p) => p.text).join("");
const mark = { type: "footnoteReference", attrs: { id: "n" } };

/** How a source's author reads: Chicago's note, short note and list, APA's citation and list. */
function printed(draft: SourceDraft) {
  const source: Source = { id: "s", ...draft };
  const data = (style: "chicago" | "apa"): ResearchData => ({ sources: [source], notes: [], footnotes: [{ id: "n", text: "", sourceId: "s" }], citationStyle: style });
  const note = data("chicago").footnotes[0];
  const entry = { id: "e", kind: "section" as const, title: "", content: { type: "doc", content: [{ type: "paragraph", content: [mark] }] }, text: "", createdAt: "", updatedAt: "" };
  const apa = formatApa(apaInput({ order: ["e"], entries: [entry as never], research: data("apa") }));
  const upTo = (text: string, stop: string) => text.slice(0, text.indexOf(stop));
  return [
    upTo(words(footnoteParts(note, data("chicago"), "full")), ", A Book"),
    upTo(words(footnoteParts(note, data("chicago"), "short")), ", A Book"),
    upTo(words(citationParts(source, "bibliography")), " A Book"),
    words(apa.inText.n),
    upTo(words(apa.references[0].parts), " (1949)"),
  ];
}

type Name = { family?: string; given?: string; literal?: string; suffix?: string; "dropping-particle"?: string; "non-dropping-particle"?: string };
const csl = (name: Name) => parseCslJson(JSON.stringify([{ type: "book", title: "A Book", author: [name], issued: { "date-parts": [[1949]] } }]), []);
const bib = (name: string) => parseBibtex(`@book{k, title = {A Book}, author = {${name}}, year = 1949}`);
const ris = (name: string) => parseRis(`TY  - BOOK\nAU  - ${name}\nTI  - A Book\nPY  - 1949\nER  - `);
const xml = (name: string) => parseEndnoteXml(`<xml><records><record><ref-type name="Book">6</ref-type><contributors><authors><author>${name}</author></authors></contributors><titles><title>A Book</title></titles><dates><year>1949</year></dates></record></records></xml>`);
const enw = (name: string) => parseEnw(`%0 Book\n%A ${name}\n%T A Book\n%D 1949\n`);

const BEAUVOIR = ["Simone de Beauvoir", "de Beauvoir", "de Beauvoir, Simone.", "(de Beauvoir, 1949)", "de Beauvoir, S."];
const GOGH = ["Vincent van Gogh", "van Gogh", "van Gogh, Vincent.", "(van Gogh, 1949)", "van Gogh, V."];
const KING = ["Martin Luther King Jr.", "King", "King, Martin Luther, Jr.", "(King, 1949)", "King, M. L., Jr."];
const WHO = ["World Health Organization", "World Health Organization", "World Health Organization.", "(World Health Organization, 1949)", "World Health Organization."];
const PLATO = ["Plato", "Plato", "Plato.", "(Plato, 1949)", "Plato."];

describe("an author's name comes through an import whole", () => {
  it.each([
    ["CSL JSON", csl({ family: "Beauvoir", given: "Simone", "non-dropping-particle": "de" }), BEAUVOIR],
    ["CSL JSON", csl({ family: "Gogh", given: "Vincent", "non-dropping-particle": "van" }), GOGH],
    ["CSL JSON", csl({ family: "King", given: "Martin Luther", suffix: "Jr." }), KING],
    ["CSL JSON", csl({ literal: "World Health Organization" }), WHO],
    ["CSL JSON", csl({ family: "Plato" }), PLATO],
    ["BibTeX", bib("de Beauvoir, Simone"), BEAUVOIR],
    ["BibTeX", bib("Vincent van Gogh"), GOGH],
    ["BibTeX", bib("King, Jr., Martin Luther"), KING],
    ["BibTeX", bib("{World Health Organization}"), WHO],
    ["BibTeX", bib("Plato"), PLATO],
    ...([["RIS", ris], ["EndNote XML", xml], ["EndNote .enw", enw]] as const).flatMap(([format, read]) => [
      [format, read("de Beauvoir, Simone"), BEAUVOIR],
      [format, read("van Gogh, Vincent"), GOGH],
      [format, read("King, Martin Luther, Jr."), KING],
      [format, read("World Health Organization"), WHO],
      [format, read("World Health Organization,"), WHO], // EndNote's own way to write an organisation
    ] as const),
  ] as const)("%s: %#", (_format, result, lines) => {
    expect(printed(result.sources[0])).toEqual(lines);
  });

  it("a particle that is dropped with the first name stands after it, as in Zotero", () => {
    const { sources: [goethe] } = csl({ family: "Goethe", given: "Johann Wolfgang", "dropping-particle": "von" });
    expect(goethe.authors).toEqual(["Johann Wolfgang von Goethe"]);
    expect(printed(goethe)).toEqual(["Johann Wolfgang von Goethe", "Goethe", "Goethe, Johann Wolfgang von.", "(Goethe, 1949)", "Goethe, J. W. von."]);
    expect(csl({ family: "Humboldt", "dropping-particle": "von" }).sources[0].authors).toEqual(["von Humboldt"]);
  });

  it("an editor keeps the particle too", () => {
    const { sources } = parseCslJson(JSON.stringify([{ type: "book", title: "A Book", editor: [{ family: "Meer", given: "Lucia", "non-dropping-particle": "van der" }] }]), []);
    expect(sources[0].creators).toEqual([{ role: "editor", given: "Lucia", family: "van der Meer" }]);
  });

  it("RIS and EndNote: a name of several words without a comma stays whole, and the preview says so once", () => {
    for (const read of [ris, xml, enw]) {
      const { sources, warnings } = read("Simone de Beauvoir");
      expect(sources[0].creators).toEqual([{ role: "author", literal: "Simone de Beauvoir" }]);
      expect(warnings).toEqual(["Names without a comma were kept whole, as organisations are written: Simone de Beauvoir. Correct any that is a person after importing."]);
      for (const name of ["de Beauvoir, Simone", "World Health Organization,", "Plato"]) expect(read(name).warnings).toEqual([]);
    }
    expect(ris("University of California,, Berkeley").sources[0].authors).toEqual(["University of California, Berkeley"]);
  });
});

describe("a looked-up source has the names its service gave", () => {
  const crossref = async (message: object) => (await lookupIdentifier("10.1234/x", { fetchText: async () => JSON.stringify({ message: { type: "book", title: ["A Book"], issued: { "date-parts": [[1949]] }, ...message } }) })).source;
  const pubmed = async (...authors: object[]) => (await lookupIdentifier("PMID: 1", { fetchText: async () => JSON.stringify({ result: { 1: { title: "A Book", authors, pubdate: "1949" } } }) })).source;

  it("Crossref: a family name of two words, an organisation, a suffix", async () => {
    expect(printed(await crossref({ author: [{ given: "Gabriel", family: "García Márquez" }] })))
      .toEqual(["Gabriel García Márquez", "García Márquez", "García Márquez, Gabriel.", "(García Márquez, 1949)", "García Márquez, G."]);
    expect(printed(await crossref({ author: [{ name: "World Health Organization" }] }))).toEqual(WHO);
    expect(printed(await crossref({ author: [{ given: "Martin Luther", family: "King", suffix: "Jr." }] }))).toEqual(KING);
    expect(printed(await crossref({ author: [{ given: "Martin Luther", family: "King Jr." }] }))).toEqual(KING);
  });

  it("Crossref: names a plain line says as well stay a plain line; a chapter keeps its editors beside its authors", async () => {
    const plain = await crossref({ author: [{ given: "Jane", family: "Smith" }, { given: "Omar", family: "Reyes" }] });
    expect([plain.authors, plain.creators]).toEqual([["Jane Smith", "Omar Reyes"], undefined]);
    const chapter = await crossref({ type: "book-chapter", author: [{ given: "Jane", family: "Smith" }, { given: "Lucia", family: "van der Meer" }], editor: [{ given: "Bo", family: "Ray" }] });
    expect(chapter.authors).toEqual(["Jane Smith", "Lucia van der Meer"]);
    expect(chapter.creators).toEqual([
      { role: "author", given: "Jane", family: "Smith" }, { role: "author", given: "Lucia", family: "van der Meer" }, { role: "editor", given: "Bo", family: "Ray" },
    ]);
  });

  it("PubMed: the family name comes first, the initials last", async () => {
    const two = await pubmed({ name: "Moriamez JC", authtype: "Author" }, { name: "Leclerc H", authtype: "Author" });
    expect(two.authors).toEqual(["J. C. Moriamez", "H. Leclerc"]);
    expect((await pubmed({ name: "van der Meer JW" })).creators).toEqual([{ role: "author", given: "J. W.", family: "van der Meer" }]);
    expect((await pubmed({ name: "King ML Jr" })).creators).toEqual([{ role: "author", given: "M. L.", family: "King", suffix: "Jr." }]);
    expect((await pubmed({ name: "Kuznetsov IuA" })).authors).toEqual(["Iu. A. Kuznetsov"]);
    expect((await pubmed({ name: "Aristotle" })).authors).toEqual(["Aristotle"]);
    expect((await pubmed({ name: "WHO Study Group", authtype: "CollectiveName" })).creators).toEqual([{ role: "author", literal: "WHO Study Group", organization: true }]);
  });

  it("a web page that gives the family name first", () => {
    const page = parseHtmlMetadata('<title>T</title><meta name="citation_author" content="García Márquez, Gabriel"><meta name="citation_author" content="Ada Lovelace">', "https://example.org");
    expect(page.authors).toEqual(["Gabriel García Márquez", "Ada Lovelace"]);
    expect(page.creators).toEqual([{ role: "author", given: "Gabriel", family: "García Márquez" }, { role: "author", given: "Ada", family: "Lovelace" }]);
  });

  it("a web page that names several people in one tag: they stand in its order", () => {
    const page = parseHtmlMetadata('<title>T</title><meta name="author" content="Jane Doe, John Roe, Ann Poe">', "https://example.org");
    expect(page.authors).toEqual(["Jane Doe, John Roe, Ann Poe"]);
    expect(words(citationParts({ id: "s", ...page }, "full"))).toMatch(/^Jane Doe, John Roe, Ann Poe, /);
    expect(parseHtmlMetadata('<title>T</title><meta name="citation_author" content="King, Martin Luther, Jr.">', "https://example.org").authors).toEqual(["Martin Luther King Jr."]);
  });

  it("no code of the web in what is printed", async () => {
    const found = await crossref({ type: "journal-article", title: ["Rights &amp; Wrongs"], "container-title": ["Philosophy &amp; Public Affairs"], DOI: "10.1002/(SICI)1:1&lt;1::AID&gt;3.0" });
    expect([found.title, found.journal, found.doi]).toEqual(["Rights & Wrongs", "Philosophy & Public Affairs", "10.1002/(SICI)1:1<1::AID>3.0"]);
  });
});

describe("BibTeX: a subtitle is part of the title", () => {
  const read = (fields: string) => parseBibtex(`@incollection{k, author = {Bird, Bob}, ${fields}}`).sources[0];
  it("joined with a colon, or after a question mark with a space; not twice", () => {
    expect(read("title = {Birds}, subtitle = {A History}").title).toBe("Birds: A History");
    expect(read("title = {Why Birds?}, subtitle = {A History}").title).toBe("Why Birds? A History");
    expect(read("title = {Birds: A History}, subtitle = {A History}").title).toBe("Birds: A History");
    expect(read("title = {Birds}, booktitle = {The Sky}, booksubtitle = {A Reader}").container).toBe("The Sky: A Reader");
  });
  it("a chapter takes its book's subtitle for the book, not for itself", () => {
    const { sources } = parseBibtex("@incollection{c, title = {Owls}, crossref = {b}}\n@book{b, title = {The Sky}, subtitle = {A Reader}}");
    expect(sources[0]).toMatchObject({ title: "Owls", container: "The Sky: A Reader" });
  });
});

describe("a web page's author tag with a comma that does not turn the name around", () => {
  const read = (name: string, tag = "author") => parseHtmlMetadata(`<title>T</title><meta name="${tag}" content="${name}">`, "https://example.org").authors;
  it.each([
    ["Jane Doe, John Roe", ["Jane Doe, John Roe"]],
    ["Jane Doe, PhD", ["Jane Doe"]],
    ["John Smith, MD", ["John Smith"]],
    ["Jane Doe, M.D., Ph.D.", ["Jane Doe"]],
    ["Jane Doe, PhD, John Roe, MD", ["Jane Doe, John Roe"]],
    ["Jane Doe, John Roe Jr.", ["Jane Doe, John Roe Jr."]],
    ["Harbor Trust, Inc.", ["Harbor Trust, Inc."]],
    ["Doe, Jane, PhD", ["Jane Doe"]],
    ["Martin Luther King, Jr.", ["Martin Luther King Jr."]],
    // Family name first is still read so.
    ["García Márquez, Gabriel", ["Gabriel García Márquez"]],
    ["Le Guin, Ursula K.", ["Ursula K. Le Guin"]],
    ["Doe, M.D.", ["M.D. Doe"]],
    ...["MA", "M.A.", "MS", "M.Sc.", "BA", "RN", "Esq.", "CPA", "MPA", "PHD", "phd", "Ph. D."].map((degree): [string, string[]] => [`Jane Doe, ${degree}`, ["Jane Doe"]]),
    ["Doe, Jane, MA", ["Jane Doe"]],
    // Initials and given names that look like a degree.
    ["de Vries, M.D.", ["M.D. de Vries"]],
    ["van der Berg, Jan Willem", ["Jan Willem van der Berg"]],
    ["Al Mamun, Md", ["Md Al Mamun"]],
    ["Smith, J., Van Dyke, M.A., Roe, B.", ["Smith, J., Van Dyke, M.A., Roe, B."]],
  ])("%j", (name, authors) => {
    expect(read(name)).toEqual(authors);
  });
  it("a tag that holds one author each may give two words on both sides", () => {
    expect(read("García Márquez, Gabriel José", "citation_author")).toEqual(["Gabriel José García Márquez"]);
  });
  it.each([
    ["van der Berg, J.D.", ["J.D. van der Berg"]],
    ["García López, MD", ["MD García López"]],
    ["Jane Doe, PhD", ["Jane Doe"]],
    ["García López, Ana, MD", ["Ana García López"]],
    ["Jane Doe, PhD, John Roe", ["Jane Doe, John Roe"]],
  ])("a tag that holds one author each: capitals alone after the family name are initials, %j", (name, authors) => {
    expect(read(name, "citation_author")).toEqual(authors);
  });
  it.each(["Jane Doe, MD, PhD", "Jane Doe, MD, MPH", "Jane Doe, JD, MBA", "García López, M.A., PhD", "Doe, MD, PhD"])("a tag that holds one author each: several credentials are not a given name, %j stays as written", (name) => {
    expect(read(name, "citation_author")).toEqual([name]);
  });
  it.each(["Jane Doe, BSN, RN", "Jane Doe, RN, BSN", "Jane Doe, PhD, FRCS", "Jane Doe, PsyD, PhD", "Jane Doe, PhD, MEd", "Jane Doe, M. D., Ph. D.", "Jane Doe, PhD, Editor", "Doe, MD, PhD"])("several credentials are not a given name: %j stays as written", (name) => {
    expect(read(name)).toEqual([name]);
  });
  it("the ; of a letter written as web code does not part two people", () => {
    expect(parseHtmlMetadata('<title>T</title><meta name="author" content="M&uuml;ller, Hans">', "https://example.org").authors).toEqual(["Hans M&uuml;ller"]);
  });
  it("an & written twice over as web code still parts two people", () => {
    for (const tag of ["author", "citation_author"]) expect(read("Smith, John &amp;amp; Jones, M.A.", tag)).toEqual(["Smith, John &amp; Jones, M.A."]);
  });
  it.each(["Smith, John; Jones, M.A.", "Smith, John and Jones, MD", "Smith, John & Jones, M.D.", "Smith, John; Jones, PhD", "Jane Doe, PhD; John Roe, MD"])("two people in one tag, the last with initials or a degree: %j stays as written", (name) => {
    expect(read(name)).toEqual([name]);
    expect(read(name, "citation_author")).toEqual([name]);
  });
  it.each([
    ["Jane Doe, MD, PhD", ["Jane Doe"]],
    ["Doe, J.D.", ["J.D. Doe"]],
    ["Doe, J., PhD", ["J. Doe"]],
    ["Doe, Jane A., MD, PhD", ["Jane A. Doe"]],
    ["Doe, John, III, MD", ["John Doe III"]],
  ])("a credential behind a clear name still goes: %j", (name, authors) => {
    expect(read(name)).toEqual(authors);
  });
  it("a very long tag is read at once", () => {
    const start = performance.now();
    read("ab ".repeat(40_000));
    expect(performance.now() - start).toBeLessThan(100);
  });
});
