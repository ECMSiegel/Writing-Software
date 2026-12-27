import { describe, expect, it, vi } from "vitest";
import type { Project } from "../model";
import type { Footnote, Source } from "./types";
import { citationCheck } from "./citationCheck";
import { CitationCheckPanel } from "./CitationCheckPanel";
import { deepFreeze } from "../test/deepFreeze";

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useId: () => "cite-check",
}));
vi.mock("../actions/context", () => ({
  useOptionalAppContext: () => null,
}));

const sources: Source[] = [
  {
    id: "book",
    kind: "book",
    title: "A Book",
    authors: ["Ada Writer"],
    publisher: "Press",
    year: "2020",
  },
  {
    id: "chapter",
    kind: "chapter",
    title: "A Chapter",
    authors: ["Bea Writer"],
    creators: [
      { role: "author", given: "Bea", family: "Writer" },
      { role: "editor", given: "Cam", family: "Editor" },
    ],
    container: "Collected Essays",
    publisher: "Press",
    year: "2021",
  },
  {
    id: "journal",
    kind: "journal",
    title: "A Journal Article",
    authors: ["Cal Scholar"],
    journal: "Journal of Examples",
    volume: "4",
    year: "2022",
  },
];

const projectFor = (
  projectSources: Source[] = sources,
  footnotes: Footnote[] = [],
  references: string[] = [],
) =>
  ({
    id: "project",
    title: "Test project",
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
    revision: 1,
    order: ["section"],
    entries: [
      {
        id: "section",
        kind: "section",
        title: "Section one",
        content: {
          type: "doc",
          content: references.map((id) => ({
            type: "paragraph",
            content: [{ type: "footnoteReference", attrs: { id } }],
          })),
        },
        text: "",
        updatedAt: "2026-01-01",
        origin: null,
      },
    ],
    research: { sources: projectSources, notes: [], footnotes },
  }) as Project;

describe("citationCheck", () => {
  it("reports missing locators for cited books, chapters, and journal articles", () => {
    const project = projectFor(
      sources,
      [
        { id: "book-note", text: "", sourceId: "book" },
        { id: "chapter-note", text: "", sourceId: "chapter" },
        { id: "journal-note", text: "", sourceId: "journal" },
      ],
      ["book-note", "book-note", "chapter-note", "journal-note"],
    );

    expect(citationCheck(project)).toEqual([
      expect.objectContaining({
        kind: "missing-page",
        sourceId: "book",
        footnoteId: "book-note",
        entryId: "section",
      }),
      expect.objectContaining({
        kind: "missing-page",
        sourceId: "chapter",
        footnoteId: "chapter-note",
        entryId: "section",
      }),
      expect.objectContaining({
        kind: "missing-page",
        sourceId: "journal",
        footnoteId: "journal-note",
        entryId: "section",
      }),
    ]);
  });

  it("accepts a locator and reports incomplete or manual citations once per source", () => {
    const incomplete: Source = {
      id: "incomplete",
      kind: "book",
      title: "Missing details",
      authors: [],
    };
    const manual: Source = {
      id: "manual",
      kind: "journal",
      title: "Manual source",
      authors: ["Dee Writer"],
      year: "2023",
    };
    const project = projectFor(
      [incomplete, manual],
      [
        { id: "i", text: "", sourceId: "incomplete", locator: "12" },
        { id: "m", text: "", sourceId: "manual", locator: "13" },
      ],
      ["i", "m"],
    );

    expect(citationCheck(project)).toEqual([
      expect.objectContaining({
        kind: "incomplete-source",
        sourceId: "incomplete",
      }),
      expect.objectContaining({
        kind: "incomplete-source",
        sourceId: "manual",
      }),
    ]);
  });

  it("counts only manuscript-referenced notes as citations and flags empty referenced notes", () => {
    const project = projectFor(
      [sources[0]],
      [
        { id: "text-only", text: "A note without a citation" },
        { id: "empty", text: "  " },
        { id: "unused-citation", text: "", sourceId: "book", locator: "12" },
      ],
      ["empty"],
    );

    expect(citationCheck(project)).toEqual([
      expect.objectContaining({ kind: "uncited-source", sourceId: "book" }),
      expect.objectContaining({
        kind: "note-without-source",
        footnoteId: "empty",
      }),
    ]);
  });
  it("accepts a named editor as the name of an edited volume", () => {
    const edited: Source = {
      id: "edited",
      kind: "book",
      title: "Edited Volume",
      authors: [],
      creators: [{ role: "editor", given: "Cam", family: "Editor" }],
      publisher: "Press",
      year: "2019",
    };
    const project = projectFor(
      [edited],
      [{ id: "e", text: "", sourceId: "edited", locator: "7" }],
      ["e"],
    );

    expect(citationCheck(project)).toEqual([]);
  });

  it("does not flag a complete anonymous work with no author or editor", () => {
    const anonymous: Source = {
      id: "anonymous",
      kind: "book",
      title: "Anonymous Report",
      authors: [],
      publisher: "City Council",
      year: "2018",
    };
    const project = projectFor(
      [anonymous],
      [{ id: "an", text: "", sourceId: "anonymous", locator: "9" }],
      ["an"],
    );

    expect(citationCheck(project)).toEqual([]);
  });

  it("does not flag missing fields when both manual notes are typed", () => {
    const typed: Source = {
      id: "typed",
      kind: "book",
      title: "Hand typed",
      authors: [],
      manualFull: "Hand full note.",
      manualShort: "Hand short note.",
    };
    const project = projectFor(
      [typed],
      [{ id: "t", text: "", sourceId: "typed", locator: "3" }],
      ["t"],
    );

    expect(citationCheck(project)).toEqual([]);
  });

  it("counts an access date as dated for a website", () => {
    const site: Source = {
      id: "site",
      kind: "website",
      title: "A Page",
      authors: ["Eve Writer"],
      website: "Example Site",
      url: "https://example.com/page",
      accessed: "2026-03-04",
    };
    const project = projectFor(
      [site],
      [{ id: "s", text: "", sourceId: "site" }],
      ["s"],
    );

    expect(citationCheck(project)).toEqual([]);
  });

  it("flags a journal article with no journal name", () => {
    const noJournal: Source = {
      id: "no-journal",
      kind: "journal",
      title: "Untitled Journal Piece",
      authors: ["Fay Scholar"],
      year: "2020",
      volume: "5",
    };
    const project = projectFor(
      [noJournal],
      [{ id: "nj", text: "", sourceId: "no-journal", locator: "5" }],
      ["nj"],
    );

    expect(citationCheck(project)).toEqual([
      expect.objectContaining({
        kind: "incomplete-source",
        sourceId: "no-journal",
      }),
    ]);
  });

  it("flags a website with no url", () => {
    const noUrl: Source = {
      id: "no-url",
      kind: "website",
      title: "Page Without Link",
      authors: ["Gil Writer"],
      website: "Example",
      year: "2024",
    };
    const project = projectFor(
      [noUrl],
      [{ id: "nu", text: "", sourceId: "no-url" }],
      ["nu"],
    );

    expect(citationCheck(project)).toEqual([
      expect.objectContaining({
        kind: "incomplete-source",
        sourceId: "no-url",
      }),
    ]);
  });

  it("does not flag an empty footnote record that the manuscript no longer references", () => {
    const project = projectFor(
      [],
      [{ id: "orphan-empty", text: "  " }],
      [],
    );

    expect(citationCheck(project)).toEqual([]);
  });

  it("reports a manuscript marker whose footnote record is missing", () => {
    const project = projectFor([], [], ["gone"]);

    expect(citationCheck(project)).toEqual([
      expect.objectContaining({
        kind: "note-without-source",
        footnoteId: "gone",
        entryId: "section",
      }),
    ]);
  });

  it("reports a referenced footnote whose source was deleted", () => {
    const project = projectFor(
      [],
      [{ id: "orphan", text: "", sourceId: "deleted-book", locator: "4" }],
      ["orphan"],
    );

    expect(citationCheck(project)).toEqual([
      expect.objectContaining({
        kind: "note-without-source",
        footnoteId: "orphan",
        entryId: "section",
        text: "This footnote's source was deleted.",
      }),
    ]);
  });

  it("never changes a frozen project it checks", () => {
    const project = projectFor(
      sources,
      [
        { id: "book-note", text: "", sourceId: "book" },
        { id: "gone-source", text: "", sourceId: "deleted-book" },
      ],
      ["book-note", "gone-source", "missing-record"],
    );
    const before = JSON.stringify(project);
    deepFreeze(project);

    expect(() => citationCheck(project)).not.toThrow();
    expect(JSON.stringify(project)).toBe(before);
  });
});

describe("citationCheck gates by kind (CH-21)", () => {
  const who = { authors: ["Ada Writer"] };
  const incompleteFor = (source: Source, locator = "1") =>
    citationCheck(
      projectFor([source], [{ id: "n", text: "", sourceId: source.id, locator }], ["n"]),
    ).filter((issue) => issue.kind === "incomplete-source");
  type Case = { name: string; source: Source; remove: Partial<Record<keyof Source, undefined>>[] };
  const cases: Case[] = [
    { name: "chapter", source: { id: "c", kind: "chapter", title: "T", ...who, container: "Essays", year: "2021" }, remove: [{ container: undefined }, { year: undefined }] },
    { name: "thesis", source: { id: "t", kind: "thesis", title: "T", ...who, institution: "State U", genre: "PhD thesis", year: "2020" }, remove: [{ institution: undefined }, { genre: undefined }, { year: undefined }] },
    { name: "report", source: { id: "r", kind: "report", title: "T", ...who, year: "2019" }, remove: [{ year: undefined }, { title: undefined }] },
    { name: "conference (event)", source: { id: "cf", kind: "conference", title: "T", ...who, event: "Annual Meeting", eventDate: "2025-05-06" }, remove: [{ event: undefined }, { eventDate: undefined }] },
    { name: "conference (container)", source: { id: "cf2", kind: "conference", title: "T", ...who, container: "Proceedings", year: "2018" }, remove: [{ container: undefined }, { year: undefined }] },
    { name: "newspaper", source: { id: "np", kind: "newspaper", title: "T", ...who, container: "The Daily", publishedDate: "2025-05-06" }, remove: [{ container: undefined }, { publishedDate: undefined }] },
    { name: "published interview", source: { id: "iv", kind: "interview", title: "T", ...who, container: "Civic Hour", publishedDate: "2025-05-06", creators: [{ role: "interviewer", given: "Eli", family: "Park" }] }, remove: [{ container: undefined }, { publishedDate: undefined }, { creators: undefined }] },
    { name: "unpublished interview", source: { id: "iu", kind: "interview", title: "T", ...who, unpublished: true, publishedDate: "2025-05-06" }, remove: [{ publishedDate: undefined }] },
    { name: "talk", source: { id: "tk", kind: "media", title: "T", ...who, eventDate: "2025-04-10" }, remove: [{ title: undefined }, { eventDate: undefined }] },
    { name: "podcast", source: { id: "pc", kind: "media", title: "T", authors: [], medium: "podcast", container: "Show", publishedDate: "2025-05-06", creators: [{ role: "host", given: "Hal", family: "Moss" }] }, remove: [{ creators: undefined }] },
    { name: "other", source: { id: "o", kind: "other", title: "T", authors: [] }, remove: [{ title: undefined }] },
  ];
  it.each(cases)("$name: complete gives no issue, each missing gate field gives one", ({ source, remove }) => {
    expect(incompleteFor(source)).toEqual([]);
    for (const gone of remove) {
      const broken = { ...source, ...gone, title: "title" in gone ? "" : source.title } as Source;
      expect(incompleteFor(broken), JSON.stringify(gone)).toHaveLength(1);
    }
  });
  it("asks for a journal name once the Journal box is emptied, whatever an import kept beside it", () => {
    const source: Source = { id: "j", kind: "journal", title: "T", ...who, container: "Nature", year: "2020" };
    expect(incompleteFor(source)).toEqual([]);
    expect(incompleteFor({ ...source, journal: "" })).toHaveLength(1);
  });
  it("needs only a title for a film or an other source, with no year", () => {
    const film: Source = { id: "f", kind: "media", title: "T", authors: [], medium: "film", year: "2020", creators: [{ role: "director", given: "Di", family: "Rector" }] };
    expect(incompleteFor(film)).toEqual([]);
    expect(incompleteFor({ id: "o", kind: "other", title: "Letter", authors: [] })).toEqual([]);
  });
  it("asks for a locator for book, chapter, journal, thesis, report and conference only", () => {
    const needs = new Set(["book", "chapter", "journal", "thesis", "report", "conference"]);
    const all: Source[] = [
      { id: "book", kind: "book", title: "T", ...who, year: "2020" },
      { id: "chapter", kind: "chapter", title: "T", ...who, container: "E", year: "2021" },
      { id: "journal", kind: "journal", title: "T", ...who, journal: "J", year: "2022" },
      { id: "thesis", kind: "thesis", title: "T", ...who, institution: "U", genre: "PhD thesis", year: "2020" },
      { id: "report", kind: "report", title: "T", ...who, year: "2019" },
      { id: "conference", kind: "conference", title: "T", ...who, event: "Meeting", year: "2018" },
      { id: "newspaper", kind: "newspaper", title: "T", ...who, container: "Daily", publishedDate: "2025-05-06" },
      { id: "interview", kind: "interview", title: "T", ...who, unpublished: true, publishedDate: "2025-05-06" },
      { id: "media", kind: "media", title: "T", ...who, eventDate: "2025-04-10" },
      { id: "other", kind: "other", title: "T", authors: [] },
      { id: "website", kind: "website", title: "T", ...who, url: "https://example.com", year: "2024" },
    ];
    for (const source of all) {
      const issues = citationCheck(projectFor([source], [{ id: "n", text: "", sourceId: source.id }], ["n"])).filter((i) => i.kind === "missing-page");
      expect(issues.length === 1, source.kind).toBe(needs.has(source.kind));
    }
  });
});

describe("citationCheck under APA (AP-16)", () => {
  const apa = (projectSources: Source[], footnotes: Footnote[], references: string[]) => {
    const project = projectFor(projectSources, footnotes, references);
    return { ...project, research: { ...project.research!, citationStyle: "apa" } } as Project;
  };
  const noYear: Source = { id: "ny", kind: "book", title: "Undated", authors: ["Ada Writer"], publisher: "Press" };

  it("does not call a source with no year incomplete (APA prints n.d.)", () => {
    const note: Footnote = { id: "n", text: "", sourceId: "ny", locator: "1" };
    expect(citationCheck(projectFor([noYear], [note], ["n"])).map((i) => i.kind)).toContain("incomplete-source");
    expect(citationCheck(apa([noYear], [note], ["n"])).filter((i) => i.kind === "incomplete-source")).toEqual([]);
  });

  it("never flags a missing page (a footnote record cannot be traced to a quote)", () => {
    const note: Footnote = { id: "n", text: "", sourceId: "book" };
    expect(citationCheck(projectFor(sources, [note], ["n"])).map((i) => i.kind)).toContain("missing-page");
    expect(citationCheck(apa(sources, [note], ["n"])).filter((i) => i.kind === "missing-page")).toEqual([]);
  });

  it("flags a source with neither author nor title, once", () => {
    const bare: Source = { id: "bare", kind: "book", title: " ", authors: [], year: "2020" };
    const notes: Footnote[] = [
      { id: "a", text: "", sourceId: "bare" },
      { id: "b", text: "", sourceId: "bare" },
    ];
    const issues = citationCheck(apa([bare], notes, ["a", "b"])).filter((i) => i.kind === "incomplete-source");
    expect(issues).toHaveLength(1);
    expect(issues[0].sourceId).toBe("bare");
  });

  it("accepts a title with no author, an author with no title, and a group author", () => {
    const list: Source[] = [
      { id: "t", kind: "report", title: "Only Title", authors: [] },
      { id: "a", kind: "report", title: "", authors: ["Ada Writer"] },
      { id: "g", kind: "report", title: "", authors: [], creators: [{ role: "author", literal: "WHO", organization: true }] },
    ];
    expect(citationCheck(apa(list, [], [])).filter((i) => i.kind === "incomplete-source")).toEqual([]);
  });

  it("still reports uncited sources and note problems", () => {
    const issues = citationCheck(apa(sources, [{ id: "e", text: "" }], ["e", "ghost"])).map((i) => i.kind);
    expect(issues).toContain("uncited-source");
    expect(issues).toContain("note-without-source");
  });
});

describe("CitationCheckPanel", () => {
  it("uses distinct row keys for two missing locators on the same source", () => {
    const issue = (footnoteId: string) => ({
      kind: "missing-page" as const,
      sourceId: "book",
      footnoteId,
      entryId: "section",
      text: "Add a page number.",
    });
    const root = CitationCheckPanel({
      issues: [issue("fn-one"), issue("fn-two")],
      onGo: () => {},
      onExportAnyway: () => {},
      onCancel: () => {},
    });
    const rows = elements(root).filter((element) => element.type === "li");
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((row) => row.key)).size).toBe(2);
  });

  it("offers navigation, export anyway, and cancel actions", () => {
    const issue = {
      kind: "missing-page" as const,
      sourceId: "book",
      footnoteId: "fn",
      entryId: "section",
      text: "Add a page number.",
    };
    const onGo = vi.fn();
    const onExportAnyway = vi.fn();
    const onCancel = vi.fn();
    const root = CitationCheckPanel({
      issues: [issue],
      onGo,
      onExportAnyway,
      onCancel,
    });
    const buttons = elements(root).filter(
      (element) => element.type === "button",
    );
    const button = (label: string) =>
      buttons.find((element) => element.props?.children === label);

    (button("Go to citation")?.props?.onClick as (() => void) | undefined)?.();
    (button("Export anyway")?.props?.onClick as (() => void) | undefined)?.();
    (button("Cancel")?.props?.onClick as (() => void) | undefined)?.();
    expect(buttons.map((element) => element.props?.children)).toEqual([
      "Go to citation",
      "Cancel",
      "Export anyway",
    ]);
    expect(onGo).toHaveBeenCalledWith(issue);
    expect(onExportAnyway).toHaveBeenCalledOnce();
    expect(onCancel).toHaveBeenCalledOnce();
  });
});

type ElementLike = {
  type?: unknown;
  key?: unknown;
  props?: Record<string, unknown>;
};
function elements(node: unknown): ElementLike[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (
    !node ||
    typeof node !== "object" ||
    !("type" in node) ||
    !("props" in node)
  )
    return [];
  const element = node as ElementLike;
  return [element, ...elements(element.props?.children)];
}

describe("citationCheck reads what the note prints from", () => {
  const checked = (source: Source) => citationCheck(projectFor([source], [{ id: "n", text: "", sourceId: source.id, locator: "4" }], ["n"]));

  it("a journal article's journal typed as the container title", () => {
    expect(checked({ id: "j", kind: "journal", title: "A", authors: ["Ann Lee"], year: "2020", container: "Journal of X" })).toEqual([]);
  });

  it("a conference talk's date kept only in the data of an older import", () => {
    expect(checked({ id: "c", kind: "conference", title: "Talk", authors: ["Ann Lee"], event: "Summit", cslData: { "event-date": { "date-parts": [[2025, 4]] } } })).toEqual([]);
  });
});
