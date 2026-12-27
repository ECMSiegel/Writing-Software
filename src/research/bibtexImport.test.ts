import { describe, expect, it } from "vitest";
import { BIBTEX_MAX_CHARS, parseBibtex, texToText } from "./bibtexImport";
import { parseCslJson } from "./cslImport";
import type { Source } from "./types";

const fixture = `
Free text, an email me@example.com, and notes that are ignored.
@comment{ignored {nested} comment}
@preamble{"\\newcommand{\\x}{y}"}
@string{lup = "Louisiana State University Press"}
@string{city = {Baton Rouge}}
@string{pubfull = lup # ", " # city}

@book{smith2019,
  author = {Smith, Jane and Garc{\\'i}a, Jos{\\'e} Mar{\\'i}a},
  title = {{The} Art of {DNA} Sequencing: A {Practical} Guide},
  publisher = pubfull,
  address = city,
  year = 2019,
  month = mar,
  edition = {2nd},
  isbn = {978-0-306-40615-7},
}
@article{jones2021,
  author = "Jones, K. and M{\\\"u}ller, H. and others",
  title = {Tides and Time},
  journal = {Journal of Coastal Research},
  volume = {37}, number = {2}, pages = {101--118},
  year = {2021},
  doi = {https://doi.org/10.1234/ABC.def},
}
@incollection{chen2020,
  author = {Chen, Mina},
  editor = {Ng, Sam and {Research Collective}},
  title = {Estuaries \\& Deltas},
  booktitle = {Coastal Methods},
  publisher = {Oak Press}, year = 2020, pages = {5--20},
}
@inbook{lee2018, author={Lee, Ann}, title={Chapter Title}, booktitle={Whole Book}, year={2018}}
@phdthesis{ocon2015, author = {Fran\\c{c}ois O'Connor}, title = {Mar\\'ee}, school = {State University}, year = 2015}
@mastersthesis{pena2016, author = {Pe\\~na, Mar\\'ia}, title = {Stra\\ss e}, school = {Uni}, year = 2016}
@misc{misc1, author = {{World Health Organization}}, title = {Global Report}, year = 2022, howpublished = {Geneva}}
@online{web1, author = {Doe, Alex}, title = {A Page}, url = {https://example.org/a_b\\_c}, urldate = {2024-03-05}, date = {2023-11-02}, organization = {Example Org}}
@techreport{tr1, author = {Rivers, Pat}, title = {Water Report}, institution = {Hydro Lab}, number = {TR-9}, year = 2017}
@inproceedings{conf1, author = {Ito, Y. and Ng, B.}, title = {Fast Tides}, booktitle = {Proceedings of the Tide Conference}, year = 2014, pages = "1--9"}
`;

describe("BibTeX import", () => {
  const result = parseBibtex(fixture, []);
  const byId = (id: string) => result.sources.find((s) => s.cslId === id)!;

  it("reads every supported entry type and ignores comments, preamble and stray text", () => {
    expect(result.sources.map((s) => [s.cslId, s.kind])).toEqual([
      ["smith2019", "book"], ["jones2021", "journal"], ["chen2020", "chapter"], ["lee2018", "chapter"],
      ["ocon2015", "thesis"], ["pena2016", "thesis"], ["misc1", "other"], ["web1", "website"],
      ["tr1", "report"], ["conf1", "conference"],
    ]);
    expect(result.sources.every((s) => s.lookupNote === "Imported from BibTeX")).toBe(true);
    expect(result.review.newSources).toHaveLength(10);
  });
  it("expands @string macros with # concatenation and months", () => {
    expect(byId("smith2019")).toMatchObject({ publisher: "Louisiana State University Press, Baton Rouge", year: "2019", edition: "2nd", isbn: "978-0-306-40615-7" });
    expect((byId("smith2019").cslData as any).issued).toEqual({ "date-parts": [[2019, 3]] });
  });
  it("strips protective braces without losing letters and decodes accents", () => {
    expect(byId("smith2019").title).toBe("The Art of DNA Sequencing: A Practical Guide");
    expect(byId("smith2019").authors).toEqual(["Jane Smith", "José María García"]);
    expect(byId("ocon2015").authors).toEqual(["François O'Connor"]);
    expect(byId("ocon2015").title).toBe("Marée");
    expect(byId("pena2016")).toMatchObject({ authors: ["María Peña"], title: "Straße" });
    expect(byId("chen2020").title).toBe("Estuaries & Deltas");
  });
  it("maps article fields, en-dash pages and normalizes the DOI", () => {
    expect(byId("jones2021")).toMatchObject({ journal: "Journal of Coastal Research", volume: "37", issue: "2", pages: "101–118", doi: "10.1234/ABC.def" });
    expect(byId("jones2021").authors).toEqual(["K. Jones", "H. Müller"]);
    expect(result.warnings.some((w) => w.includes("and others"))).toBe(true);
    expect((byId("jones2021").cslData as any).bibtex.etAl).toBe(true);
  });
  it("keeps corporate and editor creators, and container for chapters and conferences", () => {
    expect(byId("misc1").creators).toEqual([{ role: "author", literal: "World Health Organization" }]);
    expect(byId("chen2020")).toMatchObject({ container: "Coastal Methods", publisher: "Oak Press" });
    expect(byId("chen2020").creators).toEqual([{ role: "author", given: "Mina", family: "Chen" }, { role: "editor", given: "Sam", family: "Ng" }, { role: "editor", literal: "Research Collective" }]);
    expect(byId("conf1")).toMatchObject({ container: "Proceedings of the Tide Conference", pages: "1–9" });
    expect(byId("tr1")).toMatchObject({ institution: "Hydro Lab", publisher: "Hydro Lab", reportNumber: "TR-9" });
    expect(byId("ocon2015")).toMatchObject({ institution: "State University" });
  });
  it("reads url, dates and organization for online entries", () => {
    expect(byId("web1")).toMatchObject({ url: "https://example.org/a_b_c", accessed: "2024-03-05", year: "2023", website: "Example Org" });
  });
  it("keeps the raw fields in cslData", () => {
    const raw = (byId("jones2021").cslData as any).bibtex;
    expect(raw).toMatchObject({ key: "jones2021", type: "article" });
    expect(raw.fields.pages).toBe("101--118");
  });
  it("parses personal-name shapes: von, Jr and First Last", () => {
    const r = parseBibtex(`@book{a, title={T}, author={Ludwig van Beethoven and von Neumann, John and Smith, Jr., John Q. and Jean Pierre Dupont and Plato}}`);
    expect(r.sources[0].creators).toEqual([
      { role: "author", given: "Ludwig", family: "van Beethoven" },
      { role: "author", given: "John", family: "von Neumann" },
      { role: "author", given: "John Q.", family: "Smith", suffix: "Jr." },
      { role: "author", given: "Jean Pierre", family: "Dupont" },
      { role: "author", family: "Plato" },
    ]);
    expect((r.sources[0].cslData as any).author[2].suffix).toBe("Jr.");
  });
  it("handles quoted values, nested braces, parenthesised entries and bare numbers", () => {
    const r = parseBibtex(`@article(k1, title = "A {nested {deep} brace} {\\"o}" # { more}, year = 1999, journal = {J})`);
    expect(r.sources[0]).toMatchObject({ year: "1999" });
    const r2 = parseBibtex(`@article{k2, title = {A {nested {deep {brace}}} title}, journal={J}}`);
    expect(r2.sources[0].title).toBe("A nested deep brace title");
  });
  it("decodes common LaTeX", () => {
    expect(texToText("{\\\"u}ber \\c{c}a \\~n \\ss{} \\'{\\i} \\v{s} 10--20 a---b \\&")).toBe("über ça ñ ß í š 10–20 a—b &");
  });
  it("puts an accent on the whole first letter, one outside the basic plane too, with braces and without", () => {
    expect(texToText("\\'{𝑎}b")).toBe("𝑎\u0301b");
    expect(texToText("\\'𝑎b")).toBe("𝑎\u0301b");
    expect(texToText("\\v 𝑎")).toBe("𝑎\u030c");
  });
  it("lets an accent skip the blank before its letter, in a field and in a name without braces", () => {
    expect(texToText("Jos\\' e M\\\" uller \\`  a")).toBe("José Müller à");
    const r = parseBibtex(`@book{k, title = {Caf\\' e}, author = {Jos\\' e Garc\\' ia and Fran\\c cois No\\" el}, year = 2000}`);
    expect(r.sources[0]).toMatchObject({ title: "Café", authors: ["José García", "François Noël"] });
  });
  it("lets a letter command skip the blank after it in a name without braces, and ends the name at a name", () => {
    const names = (author: string) => parseBibtex(`@book{k, title = {T}, author = {${author}}, year = 2000}`).sources[0].authors;
    expect(names("S\\o ren Kierkegaard and Ana Garc\\'\\i a and \\L ukasz Nowak")).toEqual(["Søren Kierkegaard", "Ana García", "Łukasz Nowak"]);
    expect(texToText("Garc\\'\\i a")).toBe("García");
    // Another name, a particle or the next author begins after the blank.
    expect(names("Pawe\\l Nowak and Pawe\\l van Dam and Hans Strau\\ss and Bo Lee")).toEqual(["Paweł Nowak", "Paweł van Dam", "Hans Strauß", "Bo Lee"]);
    expect(names("Pawe\\l Adam Nowak and Nowak, Pawe\\l Adam and Mart\\'\\i Juan Soler")).toEqual(["Paweł Adam Nowak", "Paweł Adam Nowak", "Martí Juan Soler"]);
  });
  it("joins the blank after a letter command by what follows it, decoded, and loses no name that was read right before", () => {
    const names = (author: string) => (parseBibtex(`@book{k, title = {T}, author = {${author}}, year = 2000}`).sources[0].cslData as any)
      .author.map((n: any) => [n.given, n.family].filter(Boolean).join("|"));
    for (const [author, expected] of [
      // An accent, a brace or another letter command goes on with the word, with a comma and without.
      ["Wa\\l \\k{e}sa, Lech", "Lech|Wałęsa"], ["Wa\\l \\k esa, Lech", "Lech|Wałęsa"], ["Lech Wa\\l \\k{e}sa", "Lech|Wałęsa"],
      ["\\L \\'os, Jan", "Jan|Łós"], ["\\L {\\'o}s, Jan", "Jan|Łós"], ["Kr\\o {}yer, Peder", "Peder|Krøyer"], ["Peder Kr\\o {}yer", "Peder|Krøyer"],
      // A capital begins another word, however it is written, but not in a name all in capitals.
      ["Nowak, Pawe\\l \\'Eric", "Paweł Éric|Nowak"], ["Pawe\\l {\\'S}wider", "Paweł|Świder"], ["S\\O RENSEN, Bo", "Bo|SØRENSEN"],
      // A particle begins another word; in a family name before a comma it is the end of the word.
      ["Pawe\\l af Berg", "Paweł|af Berg"], ["Pawe\\l d'Arcy", "Paweł|d'Arcy"], ["Pawe\\l {van Dam}", "Paweł|van Dam"],
      ["Berg, Pawe\\l von", "Paweł von|Berg"], ["Go\\l da, Jan", "Jan|Gołda"], ["Jan Go\\l da", "Jan|Gołda"],
      ["Mart\\'\\i y Garc\\'\\i a, Juan", "Juan|Martí y García"], ["\\O . Hansen", "Ø.|Hansen"], ["O\\textquoteright Neil, Pat", "Pat|O’Neil"],
    ]) expect(names(author), author).toEqual([expected]);
    expect(names("Hans Strau\\ss and Wa\\l \\k{e}sa, Lech")).toEqual(["Hans|Strauß", "Lech|Wałęsa"]);
    for (const [author, expected] of [
      // "le", "der" and "da" end more given names than they begin particles there.
      ["Hansen, St\\aa le", "Ståle|Hansen"], ["Petersen, Hans Schr\\o der", "Hans Schrøder|Petersen"], ["Meir, Go\\l da", "Gołda|Meir"],
      ["Riquer, Mart\\'\\i de", "Martí de|Riquer"], ["Silva, Mart\\'\\i da", "Martí da|Silva"], ["Ji\\v{r}\\'\\i z Pod\\v{e}brad", "Jiří|z Poděbrad"], ["Pawe\\l z Krakowa", "Paweł|z Krakowa"], ["Berg, Bj\\o de la", "Bjø de la|Berg"], ["St\\aa le Hansen", "Ståle|Hansen"], ["Mari S\\o van Dam", "Mari Sø|van Dam"],
      ["Micha\\l ben Gurion", "Michał|ben Gurion"], ["Micha\\l in 't Veld", "Michał|in 't Veld"], ["Micha\\l aan de Berg", "Michał|aan de Berg"],
    ]) expect(names(author), author).toEqual([expected]);
  });
  it("renders composer-macro titles verbatim instead of dropping the command", () => {
    expect(texToText("The {\\TeX}book")).toBe("The TeXbook");
    expect(texToText("\\LaTeX")).toBe("LaTeX");
    // LaTeX swallows the space after a control word, so "A \BibTeX primer"
    // renders "A BibTeXprimer" (same rule the file already applies to \ss{}).
    expect(texToText("A \\BibTeX primer")).toBe("A BibTeXprimer");
    const r = parseBibtex(`@book{knuth1984texbook, title = {The {\\TeX}book}, author = {Knuth, Donald E.}, year = 1984}`);
    expect(r.sources[0].title).toBe("The TeXbook");
  });
  it("keeps unknown macro names as text and warns about them", () => {
    expect(texToText("The {\\METAFONT}book")).toBe("The METAFONTbook");
    expect(texToText("\\XeTeX")).toBe("XeTeX");
    // Formatting commands still just keep their argument.
    expect(texToText("An \\emph{important} \\textbf{study}")).toBe("An important study");
    const r = parseBibtex(`@book{mf, title = {The {\\METAFONT}book}, author = {Knuth, Donald E.}, year = 1986}`);
    expect(r.sources[0].title).toBe("The METAFONTbook");
    expect(r.warnings.some((w) => w.includes("\\METAFONT") && w.includes("The METAFONTbook"))).toBe(true);
  });
  it("resolves crossref for a missing booktitle", () => {
    const r = parseBibtex(`@incollection{c1, title={Ch}, author={A, B}, crossref={book1}, pages={1--2}}
@book{book1, title={The Big Book}, publisher={P}, year=2001}`);
    expect(r.sources[0]).toMatchObject({ container: "The Big Book", publisher: "P", year: "2001" });
  });
  it("warns and skips a malformed entry but imports the rest", () => {
    const r = parseBibtex(`@book{good1, title={Good One}, year=2000}
@book{bad, title={Never closed, year=2001
@book{good2, title={Good Two}, year=2002}
@book{notitle, year=2003}
@article{nokey title={x}}`);
    expect(r.sources.map((s) => s.title)).toEqual(["Good One", "Good Two"]);
    expect(r.warnings.filter((w) => /Skipped/.test(w))).toHaveLength(3);
    expect(r.skipped.invalid).toBe(3);
  });
  it("keeps unknown entry types as generic records with a warning", () => {
    const r = parseBibtex(`@manual{m1, title={Manual Title}, author={Co, A}}`);
    expect(r.sources).toHaveLength(1);
    expect(r.sources[0].kind).toBe("other");
    expect(r.warnings.some((w) => w.includes("@manual"))).toBe(true);
  });
  it("warns on duplicate keys and undefined macros but keeps both", () => {
    const r = parseBibtex(`@book{d, title={One}, publisher=nope}
@book{d, title={Two}}`);
    expect(r.sources).toHaveLength(2);
    expect(r.warnings.some((w) => w.includes("“d” appears more than once"))).toBe(true);
    expect(r.warnings.some((w) => w.includes("“nope” is not defined"))).toBe(true);
  });
  it("enforces size, entry-count and nesting limits", () => {
    expect(() => parseBibtex("x".repeat(BIBTEX_MAX_CHARS + 1))).toThrow(/larger than 5 MB/);
    const many = Array.from({ length: 5001 }, (_, i) => `@misc{k${i}, title={T${i}}}`).join("\n");
    expect(() => parseBibtex(many)).toThrow(/more than 5000 entries/);
    expect(parseBibtex(many.split("\n").slice(0, 5000).join("\n")).sources).toHaveLength(5000);
    const deep = (n: number) => `@misc{k, title=${"{".repeat(n)}x${"}".repeat(n)}}`;
    expect(() => parseBibtex(deep(51))).toThrow(/nested more than 50/);
    expect(parseBibtex(deep(49)).sources[0].title).toBe("x");
    expect(() => parseBibtex("just some text")).toThrow(/does not contain any BibTeX/);
  });
  it("stops exponential macro growth", () => {
    let defs = '@string{a0 = "xxxxxxxxxx"}\n';
    for (let i = 1; i < 40; i++) defs += `@string{a${i} = a${i - 1} # a${i - 1}}\n`;
    const r = parseBibtex(defs + "@misc{k, title={t}, note=a39}\n@misc{k2, title={ok}}");
    expect(r.sources.map((s) => s.title)).toEqual(["t", "ok"]);
    expect(r.warnings.some((w) => w.includes("too long"))).toBe(true);
  });
  it("is safe with prototype-named keys, fields, types and macros", () => {
    const r = parseBibtex(`@string{__proto__ = "polluted"}
@__proto__{constructor, title = {Proto}, __proto__ = {x}, constructor = {y}, publisher = __proto__}
@book{__proto__, title = {Book}, toString = {z}}`);
    expect(r.sources).toHaveLength(2);
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined();
    expect(Object.getPrototypeOf((r.sources[0].cslData as any).bibtex.fields)).toBe(Object.prototype);
    expect(r.sources[0].publisher).toBe("polluted");
    expect((r.sources[0].cslData as any).bibtex.fields.constructor).toBe("y");
    expect(r.sources[1].cslId).toBe("__proto__");
  });
  it("feeds duplicate detection exactly like an equivalent CSL JSON item", () => {
    const existing: Source[] = [
      { id: "e1", kind: "journal", title: "Other", authors: [], doi: "10.1234/abc.def" },
      { id: "e2", kind: "book", title: "Fresh", authors: [], isbn: "9780306406157", edition: "2" },
    ];
    const bib = `@article{x, title={Tides}, author={Jones, K.}, journal={J}, year=2021, doi={10.1234/ABC.def}}
@book{y, title={Fresh}, author={Smith, Jane}, edition={2}, isbn={978-0-306-40615-7}, year=2019}
@book{z, title={Brand New}, year=2020}`;
    const csl = [
      { id: "x", type: "article-journal", title: "Tides", author: [{ family: "Jones", given: "K." }], "container-title": "J", issued: { "date-parts": [[2021]] }, DOI: "10.1234/ABC.def" },
      { id: "y", type: "book", title: "Fresh", author: [{ family: "Smith", given: "Jane" }], edition: "2", ISBN: "978-0-306-40615-7", issued: { "date-parts": [[2019]] } },
      { id: "z", type: "book", title: "Brand New", issued: { "date-parts": [[2020]] } },
    ];
    const a = parseBibtex(bib, existing);
    const b = parseCslJson(JSON.stringify(csl), existing);
    const shape = (r: typeof a) => ({
      dup: r.review.exactDuplicates.map((d) => [d.candidateIndex, d.existingSourceIds, d.matchedBy]),
      news: r.review.newSources.map((n) => n.candidateIndex),
      possible: r.review.possibleMatches.map((p) => [p.candidateIndex, p.matches]),
      duplicates: r.review.exactDuplicates.length,
    });
    expect(shape(a)).toEqual(shape(b));
    expect(shape(a).dup.length).toBeGreaterThanOrEqual(1);
    expect(a.sources.map((s) => ({ ...s, lookupNote: "", cslData: undefined }))).toEqual(b.sources.map((s) => ({ ...s, lookupNote: "", cslData: undefined })));
  });
});

describe("BibTeX import: new source details (CH-16)", () => {
  const bib = `
@techreport{tr9, author = {Rivers, Pat}, title = {Water Report}, institution = {Hydro Lab}, number = {21-04}, year = 2017}
@article{art1, author = {Doe, Al}, title = {Eel Counts}, journal = {Fish Journal}, volume = {3}, number = {2}, eid = {e0457}, year = 2020}
@article{art2, author = {Doe, Al}, title = {Eel Counts Two}, journal = {Fish Journal}, articleno = {e0458}, year = 2020}
@phdthesis{phd1, author = {Ng, B.}, title = {Tides}, school = {State University}, year = 2015}
@mastersthesis{ms1, author = {Ng, B.}, title = {Waves}, school = {State University}, year = 2016}
@phdthesis{th1, author = {Ng, B.}, title = {Swells}, school = {State University}, type = {unpublished manuscript}, year = 2016}
@inproceedings{conf2, author = {Ito, Y.}, title = {Fast Tides}, booktitle = {Proceedings}, venue = {Riverton, OR}, eventdate = {2014-05-06}, year = 2014}
@book{reprint1, author = {Old, Ann}, title = {Reprinted}, publisher = {Press}, year = 2020, origdate = {1950-03}}
@book{reprint2, author = {Old, Ann}, title = {Reprinted Two}, publisher = {Press}, year = 2020, origyear = {1951}}
@unknownthing{u1, title = {Odd}, year = 2020}
@misc{m1, title = {Notes}, type = {Masterclass handout}, year = 2020}
@techreport{tr10, author = {Rivers, Pat}, title = {Review}, institution = {Hydro Lab}, type = {PhD programme review}, year = 2018}
`;
  const res = parseBibtex(bib, []);
  const get = (id: string) => res.sources.find((s) => s.cslId === id)!;
  it("keeps a report number as the report number, not the issue", () => {
    expect(get("tr9")).toMatchObject({ kind: "report", reportNumber: "21-04" });
    expect(get("tr9").issue).toBeUndefined();
    expect((get("tr9").cslData as any).number).toBe("21-04");
    expect((get("tr9").cslData as any).issue).toBeUndefined();
  });
  it("reads eid and articleno as the article number", () => {
    expect(get("art1")).toMatchObject({ kind: "journal", articleNumber: "e0457", issue: "2" });
    expect(get("art2")).toMatchObject({ kind: "journal", articleNumber: "e0458" });
  });
  it("writes the thesis types as Chicago prints them, and reads the type field", () => {
    expect(get("phd1").genre).toBe("PhD diss.");
    expect(get("ms1").genre).toBe("master's thesis");
    expect((get("phd1").cslData as any).genre).toBe("PhD diss.");
    expect(get("th1").genre).toBe("unpublished manuscript");
  });
  it("keeps the type field as typed for entries that are not theses", () => {
    expect(get("m1").genre).toBe("Masterclass handout");
    expect((get("m1").cslData as any).genre).toBe("Masterclass handout");
    expect(get("tr10").genre).toBe("PhD programme review");
  });
  it("reads venue, eventdate and origdate or origyear", () => {
    expect(get("conf2")).toMatchObject({ eventPlace: "Riverton, OR", eventDate: "2014-05-06" });
    expect(get("reprint1").originalDate).toBe("1950-03");
    expect(get("reprint2").originalDate).toBe("1951");
  });
  it("words the unsupported-type warning like the CSL one", () => {
    expect(res.warnings).toContain("@unknownthing “u1” is not a supported entry type, so it is filed as Other and printed in a general form. Check it before citing.");
  });
});
