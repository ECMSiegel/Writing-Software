import { describe, expect, it } from "vitest";
import { parseBibtex } from "./bibtexImport";
import { parseCslJson } from "./cslImport";
import { mergeSourceFields, reviewSourceImport, validateSourceMergeUpdates, type SourceImportField } from "./sourceMerge";
import type { Source } from "./types";
import type { SourceDraft } from "./lookup";

const candidate = (fields: Partial<SourceDraft> = {}): SourceDraft => ({
  kind: "book",
  title: "A Work",
  authors: ["Jane Smith"],
  ...fields,
});

const existing = (id: string, fields: Partial<Source> = {}): Source => ({
  id,
  ...candidate(),
  ...fields,
});

describe("reviewSourceImport", () => {
  it("reports normalized valid DOI duplicates and preserves candidate identity", () => {
    const draft = candidate({ doi: "https://dx.doi.org/10.1234/Example(2)" });
    const reviewed = reviewSourceImport([draft], [
      existing("doi-match", { doi: "DOI: 10.1234/example(2)" }),
    ]);

    expect(reviewed.exactDuplicates).toEqual([{
      candidateIndex: 0,
      candidate: draft,
      existingSourceIds: ["doi-match"],
      matchedBy: ["doi"],
    }]);
    expect(reviewed.newSources).toEqual([]);
  });

  it("does not suppress identical candidates within the imported batch", () => {
    const first = candidate();
    const second = candidate();
    const reviewed = reviewSourceImport([first, second], []);

    expect(reviewed.newSources).toEqual([
      { candidateIndex: 0, candidate: first },
      { candidateIndex: 1, candidate: second },
    ]);
    expect(reviewed.exactDuplicates).toEqual([]);
  });

  it("requires a valid ISBN, same source kind, and explicit equal edition for exactness", () => {
    const isbn = "978-0-306-40615-7";
    const draft = candidate({ isbn, edition: "2nd" });
    const sameEdition = existing("same-edition", { isbn: "9780306406157", edition: " 2ND " });
    const otherEdition = existing("other-edition", { isbn, edition: "3rd" });
    const otherKind = existing("other-kind", { isbn, edition: "2nd", kind: "chapter" });
    const missingEdition = existing("missing-edition", { isbn });

    const exact = reviewSourceImport([draft], [sameEdition]);
    const suggestions = reviewSourceImport([draft], [otherEdition, otherKind, missingEdition]);

    expect(exact.exactDuplicates[0]).toMatchObject({
      existingSourceIds: ["same-edition"],
      matchedBy: ["isbn-edition-type"],
    });
    expect(suggestions.possibleMatches[0].matches).toEqual(expect.arrayContaining([
      { existingSourceId: "other-edition", reasons: expect.arrayContaining(["isbn"]) },
      { existingSourceId: "other-kind", reasons: expect.arrayContaining(["isbn"]) },
      { existingSourceId: "missing-edition", reasons: expect.arrayContaining(["isbn"]) },
    ]));
    expect(suggestions.possibleMatches[0].matches).not.toContainEqual(
      expect.objectContaining({ existingSourceId: "same-edition" }),
    );
  });

  it("accepts only a verified Zotero item URI as exact external identity", () => {
    const verifiedDraft = candidate({ cslId: "https://www.zotero.org/users/42/items/AbC123" });
    const unverifiedDraft = candidate({ title: "Another work", cslId: "https://example.test/users/42/items/AbC123" });
    const bareDraft = candidate({ title: "Third work", cslId: "AbC123" });
    const portDraft = candidate({ title: "Fourth work", cslId: "https://zotero.org:8443/users/42/items/AbC123" });
    const verified = existing("verified", { cslId: "http://zotero.org/users/42/items/AbC123" });
    const arbitraryUrl = existing("arbitrary", { title: "Another work", cslId: "https://example.test/users/42/items/AbC123" });
    const bareId = existing("bare", { title: "Third work", cslId: "AbC123" });
    const portUrl = existing("port", { title: "Fourth work", cslId: "https://zotero.org:8443/users/42/items/AbC123" });

    const reviewed = reviewSourceImport([verifiedDraft, unverifiedDraft, bareDraft, portDraft], [verified, arbitraryUrl, bareId, portUrl]);

    expect(reviewed.exactDuplicates[0]).toMatchObject({
      existingSourceIds: ["verified"],
      matchedBy: ["external-id"],
    });
    expect(reviewed.possibleMatches).toEqual(expect.arrayContaining([
      expect.objectContaining({ candidateIndex: 1, matches: expect.arrayContaining([
      { existingSourceId: "arbitrary", reasons: expect.arrayContaining(["unverified-csl-id"]) },
      ]) }),
      expect.objectContaining({ candidateIndex: 2, matches: expect.arrayContaining([
        { existingSourceId: "bare", reasons: expect.arrayContaining(["unverified-csl-id"]) },
      ]) }),
      expect.objectContaining({ candidateIndex: 3, matches: expect.arrayContaining([
        { existingSourceId: "port", reasons: expect.arrayContaining(["unverified-csl-id"]) },
      ]) }),
    ]));
  });

  it("keeps title-only and complete creator/year/type matches as suggestions", () => {
    const draft = candidate({
      creators: [
        { role: "author", given: "Jane", family: "Smith" },
        { role: "editor", literal: "Research Group" },
      ],
      year: "2020",
    });
    const titleOnly = existing("title-only", { title: "  A   Work " });
    const complete = existing("complete", {
      title: "Different title",
      creators: [
        { role: "author", given: "Jane", family: "Smith" },
        { role: "editor", literal: "Research Group" },
      ],
      authors: [],
      year: "2020",
    });
    const sharedSurname = existing("same-surname", {
      title: "Unrelated work",
      creators: [{ role: "author", given: "John", family: "Smith" }],
      authors: [],
      year: "2020",
    });

    const reviewed = reviewSourceImport([draft], [titleOnly, complete, sharedSurname]);

    expect(reviewed.exactDuplicates).toEqual([]);
    expect(reviewed.possibleMatches[0].matches).toEqual(expect.arrayContaining([
      { existingSourceId: "title-only", reasons: expect.arrayContaining(["title"]) },
      { existingSourceId: "complete", reasons: expect.arrayContaining(["creators", "year", "kind"]) },
    ]));
    expect(reviewed.possibleMatches[0].matches).not.toContainEqual(
      expect.objectContaining({ existingSourceId: "same-surname" }),
    );
  });

  it("blocks ISBN and external-ID exact fallback when valid DOIs conflict", () => {
    const draft = candidate({
      title: "Imported title",
      doi: "10.1234/first",
      isbn: "9780306406157",
      edition: "1st",
      cslId: "https://zotero.org/users/42/items/AbC123",
    });
    const previous = existing("conflict", {
      title: "Existing title",
      doi: "10.1234/second",
      isbn: "978-0-306-40615-7",
      edition: "1st",
      cslId: "https://www.zotero.org/users/42/items/AbC123",
    });

    const reviewed = reviewSourceImport([draft], [previous]);

    expect(reviewed.exactDuplicates).toEqual([]);
    expect(reviewed.newSources).toEqual([]);
    expect(reviewed.possibleMatches[0].matches).toEqual([{
      existingSourceId: "conflict",
      reasons: expect.arrayContaining(["isbn", "external-id", "conflicting-doi"]),
    }]);
    expect(reviewed.warnings).toEqual([
      "The imported source “Imported title” has a DOI that differs from “Existing title”. Review both records before choosing.",
    ]);
  });

  it("does not mutate source records or candidate drafts", () => {
    const draft = candidate({ creators: [{ role: "author", given: "A", family: "Writer" }] });
    const old = existing("old", { creators: [{ role: "author", given: "A", family: "Writer" }] });
    const beforeDraft = structuredClone(draft);
    const beforeOld = structuredClone(old);

    reviewSourceImport([draft], [old]);

    expect(draft).toEqual(beforeDraft);
    expect(old).toEqual(beforeOld);
  });
});

// A chapter carries its book's ISBN, and from a BibTeX crossref the book's DOI too.
describe("reviewSourceImport: parts of one book", () => {
  const bib = (doi: string) => parseBibtex(`
    @book{weather, title={Weather}, edition={2}, isbn={9780306406157}, ${doi} publisher={Press}, year={2020}}
    @incollection{ice, crossref={weather}, title={Ice}, author={Amy Lee}}
    @incollection{sun, crossref={weather}, title={Sun}, author={Tom Fox}}`, []).sources;
  const held = (draft: SourceDraft): Source => ({ ...draft, id: `held-${draft.title}` });
  const rows = (found: { candidateIndex: number }[]) => found.map((row) => row.candidateIndex);

  for (const [name, doi] of [["ISBN", ""], ["ISBN and DOI", "doi={10.5555/weather},"]]) {
    it(`takes another chapter for a possible match only, and finds the same one again (${name})`, () => {
      const [book, ice, sun] = bib(doi);
      const reviewed = reviewSourceImport([ice, sun, book], [held(ice)]);
      expect(reviewed.exactDuplicates).toMatchObject([{ candidateIndex: 0, existingSourceIds: ["held-Ice"] }]);
      expect(rows(reviewed.possibleMatches)).toEqual([1, 2]);
      expect(reviewed.newSources).toEqual([]);
    });
  }
  it("judges a part by its title and its authors, whoever shares the number", () => {
    const part = (title: string, author: string, kind: Source["kind"] = "chapter") =>
      candidate({ kind, title, authors: [author], isbn: "9780306406157", edition: "2", doi: "10.5555/weather", cslData: { bibtex: { fields: { crossref: "weather" } } } });
    for (const kind of ["chapter", "conference", "other"] as const) {
      const old = held(part("Ice", "Amy Lee", kind));
      expect(rows(reviewSourceImport([part("Ice", "Amy Lee", kind)], [old]).exactDuplicates)).toEqual([0]);
      for (const other of [part("Sun", "Amy Lee", kind), part("Ice", "Tom Fox", kind)]) {
        const reviewed = reviewSourceImport([other], [old]);
        expect(reviewed.exactDuplicates).toEqual([]);
        expect(reviewed.possibleMatches[0].matches[0].reasons).toEqual(expect.arrayContaining(["isbn", "doi"]));
      }
    }
  });
  for (const type of ["paper-conference", "chapter", "dataset"]) {
    it(`finds a ${type} with its own DOI again after its title or author was corrected`, () => {
      const [imported] = parseCslJson(JSON.stringify([{ type, title: "Attention is all you need",
        author: [{ family: "Vaswani", given: "A." }], DOI: "10.5555/3295222.3295349" }]), []).sources;
      for (const corrected of [{ title: "Attention Is All You Need" }, { title: "Attention: all you need" }, { authors: ["Ashish Vaswani"] }]) {
        const reviewed = reviewSourceImport([imported], [held({ ...imported, ...corrected })]);
        expect(rows(reviewed.exactDuplicates)).toEqual([0]);
      }
    });
  }
  it("takes chapters that carry the book's DOI, with no crossref to say so, for possible matches only", () => {
    const doi = "10.5555/weather";
    const chapter = (title: string, pages?: string) => candidate({ kind: "chapter", title, doi, pages });
    const found = (one: SourceDraft, other: SourceDraft) => rows(reviewSourceImport([one], [held(other)]).exactDuplicates).length;
    expect(found(chapter("Ice", "1-20"), chapter("Sun", "21-40"))).toBe(0);
    expect(found(chapter("Ice"), candidate({ title: "Weather", doi }))).toBe(0);
    expect(found(candidate({ title: "Weather", doi }), chapter("Ice"))).toBe(0);
    // The same chapter, its title corrected.
    expect(found(chapter("Ice", "1--20"), chapter("On ice", "1\u201320"))).toBe(1);
    expect(found(chapter("Ice"), chapter("On ice", "1-20"))).toBe(1);
    // An article's DOI is its own, also from before it had its pages in the journal.
    for (const kind of ["journal", "report"] as const)
      expect(found(candidate({ kind, title: "Ice", doi, pages: "1-12" }), candidate({ kind, title: "Ice: a history", doi, pages: "233-247" }))).toBe(1);
  });
  it("still finds a whole book by its ISBN and edition alone, and two books by their DOI", () => {
    const book = (title: string, over: Partial<SourceDraft>) => candidate({ title, ...over });
    for (const over of [{ isbn: "9780306406157", edition: "2" }, { doi: "10.5555/weather" }])
      expect(rows(reviewSourceImport([book("Weather", over)], [held(book("The Weather", over))]).exactDuplicates)).toEqual([0]);
  });
});

describe("mergeSourceFields", () => {
  it("defaults to preserving the existing source, including identity and local metadata", () => {
    const old = {
      ...existing("stable-id", {
        title: "Local title",
        manualFull: "Local full note",
        manualShort: "Local short note",
        manualBibliography: "Local bibliography",
        lookupNote: "Found locally",
      }),
      localExtension: { keep: true },
    } as Source & { localExtension: { keep: boolean } };
    const imported = Object.assign(candidate({ title: "Imported title" }), { id: "attacker-id", localExtension: "imported" });

    const merged = mergeSourceFields(old, imported, []);

    expect(merged).toEqual(old);
    expect(merged).not.toBe(old);
  });

  it("copies only explicitly selected fields and replaces raw CSL only as one selected field", () => {
    const old = {
      ...existing("stable-id", {
        title: "Local title",
        doi: "10.1234/local",
        year: "1999",
        manualFull: "Local full note",
        manualShort: "Local short note",
        manualBibliography: "Local bibliography",
        lookupNote: "Found locally",
        cslData: { local: "preserve unless selected" },
      }),
      localExtension: "keep",
    } as Source & { localExtension: string };
    const imported = Object.assign(candidate({
      title: "Imported title",
      doi: "10.1234/imported",
      year: "2024",
      cslData: { id: "raw-id", custom: { preservedAsRaw: true } },
    }), { id: "attacker-id", manualFull: "Overwrite", localExtension: "overwrite", injectedTopLevel: true });

    const merged = mergeSourceFields(old, imported, ["title", "cslData"]);

    expect(merged.id).toBe("stable-id");
    expect(merged.title).toBe("Imported title");
    expect(merged.doi).toBe("10.1234/local");
    expect(merged.year).toBe("1999");
    expect(merged.cslData).toEqual({ id: "raw-id", custom: { preservedAsRaw: true } });
    expect(merged).not.toHaveProperty("raw-id");
    expect(merged).not.toHaveProperty("custom");
    expect(merged).not.toHaveProperty("injectedTopLevel");
    expect((merged as Source & { localExtension: string }).localExtension).toBe("keep");
    expect(merged.manualFull).toBe("Local full note");
    expect(merged.manualShort).toBe("Local short note");
    expect(merged.manualBibliography).toBe("Local bibliography");
    expect(merged.lookupNote).toBe("Found locally");
  });

  it("copies authors and structured creators together, clearing stale creators when absent", () => {
    const old = existing("stable-id", {
      authors: ["Old Author"],
      creators: [{ role: "author", given: "Old", family: "Author" }, { role: "editor", literal: "Old Editor" }],
    });
    const structured = candidate({
      authors: ["New Author"],
      creators: [{ role: "author", given: "New", family: "Author" }, { role: "editor", literal: "New Editor" }],
    });
    const importedWithoutCreators = candidate({ authors: ["Legacy Imported Author"] });

    expect(mergeSourceFields(old, structured, ["authorsAndCreators"])).toMatchObject({
      id: "stable-id",
      authors: ["New Author"],
      creators: [{ role: "author", given: "New", family: "Author" }, { role: "editor", literal: "New Editor" }],
    });
    expect(mergeSourceFields(old, importedWithoutCreators, ["authorsAndCreators"])).toMatchObject({
      id: "stable-id",
      authors: ["Legacy Imported Author"],
    });
    expect(mergeSourceFields(old, importedWithoutCreators, ["authorsAndCreators"])).not.toHaveProperty("creators");
  });

  it("allows explicitly selected empty values but preserves absent optional fields", () => {
    const old = existing("stable-id", { title: "Local title", cslId: "local-csl-id", isbn: "9780306406157" });
    const imported = candidate({ title: "", authors: [], creators: [], isbn: "" });

    const merged = mergeSourceFields(old, imported, ["title", "authorsAndCreators", "isbn", "cslId"]);

    expect(merged.title).toBe("");
    expect(merged.authors).toEqual([]);
    expect(merged.creators).toEqual([]);
    expect(merged.isbn).toBe("");
    expect(merged.cslId).toBe("local-csl-id");
  });

  it("copies each new source detail when it is selected, and leaves it alone otherwise", () => {
    const fields = {
      articleNumber: "e0457", reportNumber: "21-04", genre: "PhD diss.", medium: "audio", duration: "37:58", archive: "ProQuest",
      archiveLocation: "9876543", unpublished: true, eventPlace: "Riverton, OR", eventDate: "2025-05-06", section: "A", periodicalKind: "magazine",
      status: "in press", originalDate: "1843", season: "2", episode: "14", changesOverTime: true,
    } as const;
    const old = existing("stable-id", { genre: "Old", unpublished: false });
    const imported = candidate({ ...fields });
    for (const name of Object.keys(fields) as (keyof typeof fields)[]) {
      const merged = mergeSourceFields(old, imported, [name]);
      expect(merged[name]).toEqual(fields[name]);
      expect(Object.keys(merged).filter((key) => !(key in old) && key !== name)).toEqual([]);
    }
    expect(mergeSourceFields(old, imported, ["title"]).genre).toBe("Old");
  });

  it.each(["id", "notInZotero", "__proto__", "constructor", "manualFull", "unexpected"])(
    "rejects unsupported selected token %s",
    (token) => {
      const old = existing("stable-id", { manualFull: "Keep" });
      const before = structuredClone(old);
      expect(() => mergeSourceFields(old, candidate({ title: "Imported" }), [token as SourceImportField])).toThrow(/unsupported source import field/i);
      expect(old).toEqual(before);
    },
  );
});

describe("validateSourceMergeUpdates", () => {
  it("accepts valid non-conflicting updates", () => {
    const sources = [existing("s1"), existing("s2")];
    const updates = [
      { candidateIndex: 0, existingSourceId: "s1", fields: ["title"] },
      { candidateIndex: 1, existingSourceId: "s2", fields: ["year"] },
    ];
    expect(() => validateSourceMergeUpdates(sources, updates)).not.toThrow();
  });

  it("throws when multiple candidate updates target the same existing source", () => {
    const sources = [existing("s1"), existing("s2")];
    const updates = [
      { candidateIndex: 0, existingSourceId: "s1", fields: ["title"] },
      { candidateIndex: 1, existingSourceId: "s1", fields: ["year"] },
    ];
    expect(() => validateSourceMergeUpdates(sources, updates)).toThrow(
      "Update an existing source from only one imported record at a time.",
    );
  });

  it("throws when targeted source does not exist or is not unique", () => {
    const sources = [existing("s1")];
    const updates = [
      { candidateIndex: 0, existingSourceId: "s-missing", fields: ["title"] },
    ];
    expect(() => validateSourceMergeUpdates(sources, updates)).toThrow(
      "This source identity is not unique. Nothing was updated.",
    );
  });

  it("throws when update fields array is empty", () => {
    const sources = [existing("s1")];
    const updates = [
      { candidateIndex: 0, existingSourceId: "s1", fields: [] },
    ];
    expect(() => validateSourceMergeUpdates(sources, updates)).toThrow(
      "Choose the fields to update first.",
    );
  });
});
