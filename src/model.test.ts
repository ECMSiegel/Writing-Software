import { expect, it } from "vitest";
import { textOf, words, newProject, projectOrigin, validateProject, isValidGoalDeadline, type Project } from "./model";
import sourceFieldsJson from "../tests/fixtures/chicago-source-fields.json";
import { createProjectArchive, readProjectArchive } from "./projectArchive";
import { headerOf } from "./save-queue";
import { normalized } from "./organization/groups";
import { createPendingPageCopy } from "./assets/assets";
it("preserves paragraph boundaries in quoted and list fragment exports", () => {
  const paragraph = (text: string) => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  });
  expect(
    textOf({
      type: "doc",
      content: [
        {
          type: "blockquote",
          content: [paragraph("First"), paragraph("Second")],
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [paragraph("Third"), paragraph("Fourth")],
            },
          ],
        },
      ],
    }),
  ).toBe("First\nSecond\nThird\nFourth");
});
it("rejects unsupported imported editor content before it can be opened", () => {
  const p = newProject("Import");
  p.entries[0].content = { type: "doc", content: [{ type: "unknown" }] };
  expect(() => validateProject(p)).toThrow();
});
it("starts new projects with automatic short notes enabled", () => {
  expect(newProject("x").research?.autoShortNotes).toBe(true);
});
it("rejects invalid footnote forms", () => {
  const p = newProject("x");
  p.research!.footnotes.push({ id: "n", text: "", form: "sometimes" as "full" });
  expect(() => validateProject(p)).toThrow("Invalid footnote form");
});
it.each([
  ["shortTitle", 42],
  ["cslId", 42],
])("rejects a non-string source %s", (field, value) => {
  const p = newProject("x");
  p.research!.sources.push({ id: "s", kind: "book", title: "T", authors: [] });
  (p.research!.sources[0] as Record<string, unknown>)[field] = value;
  expect(() => validateProject(p)).toThrow("Invalid research source.");
});
it("accepts a source with a valid PDF reference", () => {
  const p = newProject("x");
  p.research!.sources.push({
    id: "s", kind: "book", title: "T", authors: [],
    pdf: { assetId: "a".repeat(64), name: "t.pdf", byteLength: 10 },
  });
  expect(() => validateProject(p)).not.toThrow();
});
it.each([
  ["a string", "x.pdf"],
  ["an array", []],
  ["a short asset id", { assetId: "abc", name: "t.pdf", byteLength: 10 }],
  ["an uppercase asset id", { assetId: "A".repeat(64), name: "t.pdf", byteLength: 10 }],
  ["a numeric name", { assetId: "a".repeat(64), name: 5, byteLength: 10 }],
  ["a zero length", { assetId: "a".repeat(64), name: "t.pdf", byteLength: 0 }],
  ["a fractional length", { assetId: "a".repeat(64), name: "t.pdf", byteLength: 1.5 }],
])("rejects a source PDF that is %s", (_label, pdf) => {
  const p = newProject("x");
  p.research!.sources.push({ id: "s", kind: "book", title: "T", authors: [] });
  (p.research!.sources[0] as Record<string, unknown>).pdf = pdf;
  expect(() => validateProject(p)).toThrow("Invalid research source.");
});
it("rejects a non-boolean automatic short note preference", () => {
  const p = newProject("x");
  (p.research as { autoShortNotes?: unknown }).autoShortNotes = "yes";
  expect(() => validateProject(p)).toThrow("Invalid research data.");
});
it.each([
  [null], [[]], ["ibid"], [{ scope: "chapter", repeats: "short" }], [{ scope: "section", repeats: "op. cit." }],
  [{ scope: "section" }], [{ repeats: "ibid" }],
])("rejects an invalid citation policy %j", (citationPolicy) => {
  const p = newProject("x");
  (p.research as { citationPolicy?: unknown }).citationPolicy = citationPolicy;
  expect(() => validateProject(p)).toThrow("Invalid research data.");
});
it.each([["mla"], [null], [1], ["APA"]])("rejects an invalid citation style %j", (citationStyle) => {
  const p = newProject("x");
  (p.research as { citationStyle?: unknown }).citationStyle = citationStyle;
  expect(() => validateProject(p)).toThrow("Invalid research data.");
});
it.each([["yes"], [1], [null]])("rejects a footnote narrative flag %j that is not a boolean", (narrative) => {
  const p = newProject("x");
  p.research!.footnotes.push({ id: "n", text: "", narrative: narrative as unknown as boolean });
  expect(() => validateProject(p)).toThrow("Invalid research note.");
});
it("accepts the APA style and a narrative flag, and a project without them is unchanged", () => {
  const p = newProject("x");
  expect(p.research?.citationStyle).toBeUndefined();
  expect(() => validateProject(p)).not.toThrow();
  p.research!.citationStyle = "apa";
  p.research!.footnotes.push({ id: "n", text: "", narrative: true }, { id: "m", text: "", narrative: false });
  expect(() => validateProject(p)).not.toThrow();
});
const goodHighlight = {
  id: "h1", v: 1, assetId: "asset-1", holderId: "s1", page: 0, start: 0, end: 5, text: "Hello", before: "", after: " there",
  rects: [[0.1, 0.1, 0.2, 0.02]], createdAt: "2026-12-10T10:00:00.000Z",
};
it("accepts PDF highlights, and a project with none", () => {
  const p = newProject("x");
  expect(p.research?.highlights).toBeUndefined();
  expect(() => validateProject(p)).not.toThrow();
  (p.research as { highlights?: unknown }).highlights = [goodHighlight, { ...goodHighlight, id: "h2", rects: "a deeper problem" }];
  expect(() => validateProject(p)).not.toThrow();
  (p.research as { highlights?: unknown }).highlights = [];
  expect(() => validateProject(p)).not.toThrow();
});
it.each([["x"], [{ id: "a", assetId: "b" }], [null], [7]])("rejects research highlights %j that are not an array", (highlights) => {
  const p = newProject("x");
  (p.research as { highlights?: unknown }).highlights = highlights;
  expect(() => validateProject(p)).toThrow("Invalid research highlights.");
});
it.each([[{ id: 1 }], [{ id: "a" }], [{ assetId: "b" }], [{ id: "a", assetId: 2 }], [null], ["h"], [[]]])(
  "rejects a research highlight %j without a string id and assetId",
  (element) => {
    const p = newProject("x");
    (p.research as { highlights?: unknown }).highlights = [goodHighlight, element];
    expect(() => validateProject(p)).toThrow("Invalid research highlights.");
  },
);
it("accepts a valid citation policy, keeps extra fields, and allows none", () => {
  const p = newProject("x");
  expect(p.research?.citationPolicy).toBeUndefined();
  expect(() => validateProject(p)).not.toThrow();
  (p.research as { citationPolicy?: unknown }).citationPolicy = { scope: "section", repeats: "ibid", later: 1 };
  expect(() => validateProject(p)).not.toThrow();
});
it.each([
  null, [], "goal", { totalWords: 0 }, { dailyWords: -1 },
  { totalWords: 2.5 }, { dailyWords: "10" },
  { deadline: "tomorrow" }, { deadline: "2026-02-30" },
  { deadline: "2026-02-29" }, { deadline: "10000-01-01" },
])("rejects invalid writing goals: %j", (goals) => {
  expect(() => validateProject({ ...newProject("Goals"), goals })).toThrow("Invalid writing goals");
});
it("accepts additive writing goals and cleared goals", () => {
  expect(() => validateProject({ ...newProject("Goals"), goals: { totalWords: 1000, dailyWords: 50, deadline: "2026-10-31" } })).not.toThrow();
  expect(() => validateProject({ ...newProject("Goals"), goals: { deadline: "2024-02-29" } })).not.toThrow();
  expect(() => validateProject({ ...newProject("Goals"), goals: { deadline: "0000-01-01" } })).not.toThrow();
  expect(() => validateProject({ ...newProject("Goals"), goals: {} })).not.toThrow();
});

it.each([
  ["2026-02-28", true],
  ["2024-02-29", true],
  ["2026-02-29", false],
  ["2026-02-30", false],
  ["10000-01-01", false],
  ["0000-01-01", true],
])("validates goal deadline %s as %s", (date, valid) => {
  expect(isValidGoalDeadline(date)).toBe(valid);
});

it("accepts additive structured source data and retains raw prototype-named CSL fields", () => {
  const p = newProject("Sources");
  p.research!.sources.push({ id: "s", kind: "chapter", title: "T", authors: ["Organization"], creators: [{ role: "author", literal: "Organization" }], cslData: JSON.parse('{"__proto__":{"kept":true},"constructor":"raw"}'), edition: "2" });
  expect(() => validateProject(p)).not.toThrow();
  const restored = JSON.parse(JSON.stringify(p));
  validateProject(restored);
  expect(Object.hasOwn(restored.research!.sources[0].cslData!, "__proto__")).toBe(true);
  expect(({} as { kept?: boolean }).kept).toBeUndefined();
});
it.each([ { creators: "bad" }, { creators: [{ role: 7 }] }, { creators: [{ role: "author", literal: 7 }] }, { cslData: [] }, { manualFull: 7 }, { edition: 7 } ])("rejects malformed additive source data %j", (fields) => {
  const p = newProject("Sources");
  p.research!.sources.push({ id: "s", kind: "book", title: "T", authors: [], ...fields } as never);
  expect(() => validateProject(p)).toThrow("Invalid research source.");
});

// CH-1: the new Chicago/APA source fields are optional, typed and checked.
const sourceFieldsFixture = () => structuredClone(sourceFieldsJson) as unknown as Project;
it("accepts every new source detail, and a project written without any of them", () => {
  const p = sourceFieldsFixture();
  expect(() => validateProject(p)).not.toThrow();
  p.research!.sources[0].creators![0].suffix = "Jr.";
  expect(() => validateProject(p)).not.toThrow();
  const old = newProject("Old");
  old.research!.sources.push({ id: "s", kind: "book", title: "T", authors: ["A B"] });
  expect(() => validateProject(old)).not.toThrow();
});
it.each([
  { articleNumber: 7 }, { reportNumber: 7 }, { genre: 7 }, { medium: 7 }, { duration: 7 }, { archive: 7 },
  { archiveLocation: 7 }, { eventPlace: 7 }, { eventDate: 7 }, { section: 7 }, { status: 7 }, { originalDate: 7 },
  { season: 7 }, { episode: 7 }, { unpublished: "yes" }, { changesOverTime: 1 }, { notInZotero: "no" },
  { periodicalKind: "journal" }, { periodicalKind: 7 },
  { creators: [{ role: "author", organization: "y" }] }, { creators: [{ role: "author", abbreviation: 3 }] },
  { creators: [{ role: "author", suffix: 3 }] },
])("rejects a malformed new source detail %j", (fields) => {
  const p = newProject("Sources");
  p.research!.sources.push({ id: "s", kind: "book", title: "T", authors: [], ...fields } as never);
  expect(() => validateProject(p)).toThrow("Invalid research source.");
});
it.each([
  ["footnote locatorLabel", (p: Project) => { p.research!.footnotes.push({ id: "f", text: "t", locatorLabel: 3 } as never); }],
  ["zoteroVersion as text", (p: Project) => { (p.research as unknown as Record<string, unknown>).zoteroVersion = "1"; }],
  ["zoteroVersion not finite", (p: Project) => { (p.research as unknown as Record<string, unknown>).zoteroVersion = Infinity; }],
])("rejects a malformed %s", (_name, mutate) => {
  const p = newProject("Research");
  mutate(p);
  expect(() => validateProject(p)).toThrow("Invalid research data.");
});

const validAssetId = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

it("extracts image alt text as its own block in textOf and includes it in word count", () => {
  const doc = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Before image" }] },
      { type: "image", attrs: { assetId: validAssetId, alt: "A scenic mountain landscape" } },
      { type: "paragraph", content: [{ type: "text", text: "After image" }] },
    ],
  };
  expect(textOf(doc)).toBe("Before image\nA scenic mountain landscape\nAfter image");
  expect(words(textOf(doc))).toBe(8);
});

it("extracts empty string for image with no alt text and adds no phantom words", () => {
  const doc = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "First" }] },
      { type: "image", attrs: { assetId: validAssetId } },
      { type: "paragraph", content: [{ type: "text", text: "Second" }] },
    ],
  };
  expect(textOf(doc)).toBe("First\n\nSecond");
  expect(words(textOf(doc))).toBe(2);
});

it("separates table cells with whitespace and table rows with newlines in textOf", () => {
  const doc = {
    type: "doc",
    content: [
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "Col A" }] }] },
              { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "Col B" }] }] },
            ],
          },
          {
            type: "tableRow",
            content: [
              { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Val 1" }] }] },
              { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Val 2" }] }] },
            ],
          },
        ],
      },
    ],
  };
  expect(textOf(doc)).toBe("Col A Col B\nVal 1 Val 2");
  expect(words(textOf(doc))).toBe(8);
});

it("handles empty table cells without corrupting word count", () => {
  const doc = {
    type: "doc",
    content: [
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Alpha" }] }] },
              { type: "tableCell", content: [{ type: "paragraph" }] },
              { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Beta" }] }] },
            ],
          },
        ],
      },
    ],
  };
  expect(textOf(doc)).toBe("Alpha  Beta");
  expect(words(textOf(doc))).toBe(2);
});

it("validates project containing valid image and table nodes", () => {
  const p = newProject("Valid Media");
  p.entries[0].content = {
    type: "doc",
    content: [
      {
        type: "image",
        attrs: { assetId: validAssetId, alt: "Alt text", width: 400, height: 300, title: null },
      },
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              {
                type: "tableCell",
                attrs: { colspan: 1, rowspan: 1 },
                content: [{ type: "paragraph", content: [{ type: "text", text: "Cell text" }] }],
              },
            ],
          },
        ],
      },
    ],
  };
  p.entries[0].text = textOf(p.entries[0].content);
  expect(() => validateProject(p)).not.toThrow();
  const quotedTable = p.entries[0].content.content![1];
  p.entries[0].content = {
    type: "doc",
    content: [{ type: "blockquote", content: [quotedTable] }],
  };
  p.entries[0].text = textOf(p.entries[0].content);
  expect(() => validateProject(p)).not.toThrow();
});

it("rejects nested tables inside a table cell", () => {
  const p = newProject("Nested Table");
  p.entries[0].content = {
    type: "doc",
    content: [
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              {
                type: "tableCell",
                attrs: { colspan: 1, rowspan: 1 },
                content: [
                  {
                    type: "table",
                    content: [
                      {
                        type: "tableRow",
                        content: [
                          {
                            type: "tableCell",
                            attrs: { colspan: 1, rowspan: 1 },
                            content: [{ type: "paragraph", content: [{ type: "text", text: "Deep" }] }],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
  p.entries[0].text = textOf(p.entries[0].content);
  expect(() => validateProject(p)).toThrow(RangeError);
});

it.each([
  ["empty string", ""],
  ["short hex", "0123456789abcdef"],
  ["63 chars", "a".repeat(63)],
  ["65 chars", "a".repeat(65)],
  ["uppercase hex", "A".repeat(64)],
  ["non-hex chars", "g".repeat(64)],
  ["undefined", undefined],
  ["number", 12345],
  ["null", null],
])("rejects image with invalid assetId (%s)", (_desc, badId) => {
  const p = newProject("Bad Asset");
  p.entries[0].content = {
    type: "doc",
    content: [
      {
        type: "image",
        attrs: { assetId: badId as unknown as string, alt: "Bad" },
      },
    ],
  };
  p.entries[0].text = textOf(p.entries[0].content);
  expect(() => validateProject(p)).toThrow(RangeError);
});

it("keeps sidebarHidden through a structuredClone and JSON round trip", () => {
  const project = {
    ...newProject("Sidebar switches"),
    sidebarHidden: ["comments", "history"],
  };
  const round = JSON.parse(JSON.stringify(structuredClone(project)));
  expect(round.sidebarHidden).toEqual(["comments", "history"]);
  expect(() => validateProject(round)).not.toThrow();
});

// HS9: top-level sections are additive metadata (Project.groups, Project.groupTitles, Entry.group).
it("validates top-level section fields and keeps them through the archive and save-queue header", async () => {
  const base = newProject("Sections");
  const grouped = {
    ...base,
    groups: [{ id: "g1", title: "Part two", colour: "purple" as const }],
    groupTitles: { manuscript: "Chapters" },
    entries: [{ ...base.entries[0], group: "g1" }],
  };
  expect(() => validateProject(structuredClone(grouped))).not.toThrow();
  // An unknown group id on an entry is tolerated (the sidebar shows it under Manuscript).
  expect(() => validateProject({ ...grouped, entries: [{ ...base.entries[0], group: "gone" }] })).not.toThrow();
  for (const groups of [{}, [{ id: "", title: "x" }], [{ id: "g", title: " " }], [{ id: "g", title: "a" }, { id: "g", title: "b" }], [{ id: "manuscript", title: "x" }]])
    expect(() => validateProject({ ...grouped, groups })).toThrow();
  expect(() => validateProject({ ...grouped, groupTitles: { manuscript: 3 } })).toThrow();
  expect(() => validateProject({ ...grouped, groupTitles: { read: "x" } })).toThrow();
  expect(() => validateProject({ ...grouped, entries: [{ ...base.entries[0], group: 5 }] })).toThrow();
  const { project } = await readProjectArchive(await createProjectArchive(grouped as never, async () => { throw new Error("no assets"); }));
  expect(project.groups).toEqual(grouped.groups);
  expect(project.groupTitles).toEqual(grouped.groupTitles);
  expect(project.entries[0].group).toBe("g1");
  const header = JSON.parse(JSON.stringify(headerOf(grouped as never)));
  expect(header.groups).toEqual(grouped.groups);
  expect(header.groupTitles).toEqual(grouped.groupTitles);
});

// T12: built-in header colours are per-project additive metadata.
it("keeps headerColours through validation, the archive and the save-queue header", async () => {
  const coloured = { ...newProject("Colours"), headerColours: { fragments: "purple" as const, research: "teal" as const } };
  expect(() => validateProject(structuredClone(coloured))).not.toThrow();
  const { project } = await readProjectArchive(await createProjectArchive(coloured as never, async () => { throw new Error("no assets"); }));
  expect(project.headerColours).toEqual(coloured.headerColours);
  expect(JSON.parse(JSON.stringify(headerOf(coloured as never))).headerColours).toEqual(coloured.headerColours);
});

// MY02: every new field is optional. Each row gives a project with one field set to a value that must
// be accepted and one that must be rejected.
const withDocumentSettings = (documentSettings: Record<string, unknown>) => ({ ...newProject("Document"), documentSettings });
const withPageLayout = (pageLayout: Record<string, unknown>) => ({
  ...newProject("Layout"),
  pageLayout: { mode: "pages", paper: "letter", margin: 96, zoom: 100, ...pageLayout },
});
const withSnapshot = (snapshot: unknown) => {
  const p = newProject("Snapshot");
  p.research = { ...p.research!, sources: [{ id: "s1", kind: "book", title: "A Book", authors: [], snapshot: snapshot as never }] };
  return p;
};
const fourSides = { top: 96, right: 96, bottom: 96, left: 96 };
it.each([
  ["Project.settings", (v: unknown) => ({ ...newProject("Settings"), settings: v }), { theme: "quiet", count: 3 }, "loose"],
  ["Project.bottomOrder", (v: unknown) => ({ ...newProject("Bottom"), bottomOrder: v }), ["research", "history"], [1]],
  ["documentSettings.font", (v: unknown) => withDocumentSettings({ font: v }), "Georgia", ""],
  ["documentSettings.margins", (v: unknown) => withDocumentSettings({ margins: v }), fourSides, { top: 1, right: 1, bottom: 1 }],
  ["documentSettings.pageFooterText", (v: unknown) => withDocumentSettings({ pageFooterText: v }), "Short title", 3],
  ["documentSettings.pageNumberStyle", (v: unknown) => withDocumentSettings({ pageNumberStyle: v }), "n-of-total", "roman"],
  ["documentSettings.frontMatterEnd", (v: unknown) => withDocumentSettings({ frontMatterEnd: v }), "section-id", 7],
  ["documentSettings.notes", (v: unknown) => withDocumentSettings({ notes: v }), "end", "margin"],
  ["documentSettings.noteNumbering", (v: unknown) => withDocumentSettings({ noteNumbering: v }), "per-section", "global"],
  ["documentSettings.toc", (v: unknown) => withDocumentSettings({ toc: v }), true, "yes"],
  ["documentSettings.hyphenate", (v: unknown) => withDocumentSettings({ hyphenate: v }), false, 0],
  ["documentSettings.paragraphLook", (v: unknown) => withDocumentSettings({ paragraphLook: v }), "space", "block"],
  ["pageLayout.margins", (v: unknown) => withPageLayout({ margins: v }), fourSides, { top: 96, right: 96, bottom: 96 }],
  ["pageLayout.marginsLinked", (v: unknown) => withPageLayout({ marginsLinked: v }), false, "no"],
  ["pageLayout.lineLength", (v: unknown) => withPageLayout({ lineLength: v }), 640, "wide"],
  ["pageLayout.paper legal", (v: unknown) => withPageLayout({ paper: v }), "legal", "tabloid"],
  ["Source.snapshot", (v: unknown) => withSnapshot(v), { assetId: "a".repeat(64), fetchedAt: "2026-01-02T03:04:05.000Z" }, { assetId: "not-hex", fetchedAt: "2026-01-02T03:04:05.000Z" }],
])("accepts a well-formed %s and rejects a malformed one", (_name, make, good, bad) => {
  expect(() => validateProject(structuredClone(make(good)))).not.toThrow();
  expect(() => validateProject(structuredClone(make(bad)))).toThrow();
});

it("validateProject drops an unsafe screenFont instead of refusing the project", () => {
  const p = withDocumentSettings({ screenFont: "a;b", font: "serif" }) as never as ReturnType<typeof newProject>;
  expect(() => validateProject(p)).not.toThrow();
  expect(p.documentSettings).not.toHaveProperty("screenFont");
  expect(p.documentSettings?.font).toBe("serif");
  const ok = withDocumentSettings({ screenFont: "Source Sans 3" }) as never as ReturnType<typeof newProject>;
  validateProject(ok);
  expect(ok.documentSettings?.screenFont).toBe("Source Sans 3");
});

// MY02 round trip: one project carrying every new field comes back identical.
function everyNewField(snapshotId = "a".repeat(64)) {
  const p = newProject("Every new field");
  return {
    ...p,
    settings: { theme: "quiet", count: 3, nested: { on: true } },
    bottomOrder: ["research", "history"],
    pageLayout: { mode: "pages" as const, paper: "legal" as const, margin: 96, zoom: 100, margins: fourSides, marginsLinked: false, lineLength: 640 },
    documentSettings: {
      font: "Georgia",
      screenFont: "Source Sans 3",
      margins: { top: 1, right: 1, bottom: 1, left: 1 },
      pageFooterText: "Short title",
      pageNumberStyle: "n-of-total" as const,
      frontMatterEnd: p.order[0],
      notes: "end" as const,
      noteNumbering: "per-section" as const,
      toc: true,
      hyphenate: false,
      paragraphLook: "space" as const,
    },
    research: {
      ...p.research!,
      sources: [{ id: "s1", kind: "book" as const, title: "A Book", authors: ["Ada Lovelace"], snapshot: { assetId: snapshotId, fetchedAt: "2026-01-02T03:04:05.000Z" } }],
    },
  };
}
it("keeps every new field identical through the archive and normalized()", async () => {
  // The snapshot is a real page copy: the archive must carry its bytes, so the fixture has to supply them.
  const copy = await createPendingPageCopy("<html><body><p>Saved page</p></body></html>");
  const full = everyNewField(copy.id);
  expect(() => validateProject(structuredClone(full))).not.toThrow();
  expect(normalized(full)).toEqual(full);
  const { project, assets } = await readProjectArchive(await createProjectArchive(full as never, async (id) => {
    if (id !== copy.id) throw new Error("no assets");
    return copy;
  }));
  expect(assets.map((a) => a.id)).toEqual([copy.id]);
  expect(project).toEqual(full);
});

// MY62a: validateProject mirrors the Rust rich-text check in src-tauri/src/store.rs (about lines 1179-1325).
const para = (text = "x", marks?: unknown[]) => ({ type: "paragraph", content: [{ type: "text", text, ...(marks ? { marks } : {}) }] });
const cell = (attrs: Record<string, unknown> = {}, content: unknown[] = [para()]) => ({ type: "tableCell", attrs, content });
const row = (...cells: unknown[]) => ({ type: "tableRow", content: cells });
const table = (...rows: unknown[]) => ({ type: "table", content: rows });
const withDoc = (...blocks: unknown[]) => {
  const p = newProject("Rust mirror");
  p.entries[0].content = { type: "doc", content: blocks } as never;
  p.entries[0].text = "x";
  return p;
};
const nestedQuotes = (n: number): unknown => {
  let node: unknown = para();
  for (let i = 0; i < n; i++) node = { type: "blockquote", content: [node] };
  return node;
};
const nestedArray = (n: number): unknown => {
  let v: unknown = 1;
  for (let i = 0; i < n; i++) v = [v];
  return v;
};

// A bullet list nested n deep whose innermost text carries a bold mark: content depth is 4n + 7 (doc = 1).
const nestedLists = (n: number): unknown => {
  let node: unknown = para("x", [{ type: "bold" }]);
  for (let i = 0; i < n; i++) node = { type: "bulletList", content: [{ type: "listItem", content: [para(), node] }] };
  return node;
};
it("MY62a depth cap sits at the save limit: 123 levels saves, more is refused", () => {
  expect(() => validateProject(withDoc(nestedQuotes(30)))).not.toThrow();
  expect(() => validateProject(withDoc(nestedQuotes(58)))).not.toThrow();
  expect(() => validateProject(withDoc(nestedQuotes(60)))).toThrow("nested too deeply");
  expect(() => validateProject(withDoc(nestedLists(24)))).not.toThrow();
  expect(() => validateProject(withDoc(nestedLists(29)))).not.toThrow();
  expect(() => validateProject(withDoc(nestedLists(30)))).toThrow("nested too deeply");
  expect(() => validateProject(withDoc(nestedLists(20000)))).toThrow("nested too deeply");
});
it("MY62a refuses 200 nested arrays in a paragraph attribute", () => {
  expect(() => validateProject(withDoc({ type: "paragraph", attrs: { textAlign: nestedArray(200) } }))).toThrow("nested too deeply");
});
it("MY62a refuses 200 nested arrays in a mark attribute", () => {
  expect(() => validateProject(withDoc(para("x", [{ type: "bold", attrs: { x: nestedArray(200) } }])))).toThrow("nested too deeply");
});
it("MY62a refuses table spans outside 1..50", () => {
  for (const bad of [0, 51, -1, 1.5])
    expect(() => validateProject(withDoc(table(row(cell({ colspan: bad })))))).toThrow();
  expect(() => validateProject(withDoc(table(row(cell({ rowspan: 51 })))))).toThrow();
});
it("MY62a refuses bad colwidth lists", () => {
  expect(() => validateProject(withDoc(table(row(cell({ colwidth: Array(51).fill(10) })))))).toThrow();
  expect(() => validateProject(withDoc(table(row(cell({ colwidth: [-1] })))))).toThrow();
  expect(() => validateProject(withDoc(table(row(cell({ colwidth: "wide" })))))).toThrow();
  expect(() => validateProject(withDoc(table(row(cell({ colwidth: [100_001] })))))).toThrow();
  expect(() => validateProject(withDoc(table(row(cell({ colwidth: [120] })))))).not.toThrow();
});
it("MY62a refuses a ragged table and accepts a merged one that fills the grid", () => {
  expect(() => validateProject(withDoc(table(row(cell(), cell()), row(cell()))))).toThrow();
  expect(() => validateProject(withDoc(table(row(cell({ colspan: 2 })), row(cell(), cell()))))).not.toThrow();
  expect(() => validateProject(withDoc(table(row(cell({ rowspan: 2 }), cell()), row(cell()))))).not.toThrow();
  expect(() => validateProject(withDoc(table(row(cell({ rowspan: 2 })))))).toThrow();
});
it("MY62a refuses a table nested in a table cell, even through a list or quote", () => {
  const inner = table(row(cell()));
  expect(() => validateProject(withDoc(table(row(cell({}, [inner])))))).toThrow();
  expect(() => validateProject(withDoc(table(row(cell({}, [{ type: "blockquote", content: [inner] }])))))).toThrow();
});
it("MY62a refuses image attributes the Rust check refuses", () => {
  const id = "a".repeat(64);
  expect(() => validateProject(withDoc({ type: "image", attrs: { assetId: id, alt: 5 } }))).toThrow();
  expect(() => validateProject(withDoc({ type: "image", attrs: { assetId: id, caption: { a: 1 } } }))).toThrow();
  expect(() => validateProject(withDoc({ type: "image", attrs: { assetId: id, alt: "ok", title: null, caption: "c" } }))).not.toThrow();
});
it("MY62a: structure rules the schema already enforces still refuse (empty nodes, wrong children, empty text)", () => {
  expect(() => validateProject(withDoc({ type: "bulletList", content: [] }))).toThrow();
  expect(() => validateProject(withDoc({ type: "bulletList", content: [para()] }))).toThrow();
  expect(() => validateProject(withDoc({ type: "listItem", content: [para()] }))).toThrow();
  expect(() => validateProject(withDoc({ type: "blockquote", content: [{ type: "text", text: "x" }] }))).toThrow();
  expect(() => validateProject(withDoc({ type: "paragraph", content: [{ type: "text", text: "" }] }))).toThrow();
  expect(() => validateProject(withDoc({ type: "codeBlock", content: [para()] }))).toThrow();
  expect(() => validateProject(withDoc({ type: "horizontalRule", content: [para()] }))).toThrow();
});
const fmtAttrs = (p: ReturnType<typeof withDoc>) => p.entries[0].content.content![0].content![0].marks![0].attrs as Record<string, unknown>;
it("MY62a: hostile textFormat fontFamily and fontSize are blanked", () => {
  const hostile = [
    "x; background: url(https://evil.example/a.png)",
    "URL(https://evil.example)",
    "a{b}",
    "a}",
    "a\\b",
    "a<b>",
    "a\nb",
    "a\u0000b",
    "a\u007fb",
    "   ",
    "",
    12,
  ];
  for (const v of hostile) {
    const p = withDoc(para("x", [{ type: "textFormat", attrs: { fontFamily: v, fontSize: v } }]));
    validateProject(p);
    expect(fmtAttrs(p)).toEqual({ fontFamily: null, fontSize: null });
  }
  const q = withDoc(para("x", [{ type: "textFormat", attrs: { fontSize: '12pt"x' } }]));
  validateProject(q);
  expect(fmtAttrs(q).fontSize).toBeNull();
  const r = withDoc(para("x", [{ type: "textFormat", attrs: { fontFamily: '"Segoe UI", serif' } }]));
  validateProject(r);
  expect(fmtAttrs(r).fontFamily).toBe('"Segoe UI", serif');
});
it("MY62a: real-world textFormat values are kept unchanged", () => {
  const families = [
    "Georgia", "Times New Roman", "宋体", "Mrs. Saint Delafield", "M+ 1p", "Font_Awesome", "AT&T Font", "Calibri (Body)",
    '"Source Sans 3", sans-serif', "'Noto Serif', serif",
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif',
  ];
  const sizes = ["8pt", "12pt", "7.5pt", "10.5pt", "96pt", "0.5pt", "500pt", "1638pt", "16px", "1.2em", "120%", "medium", "x-large"];
  for (const fontFamily of families)
    for (const fontSize of sizes) {
      const p = withDoc(para("x", [{ type: "textFormat", attrs: { fontFamily, fontSize, color: null } }]));
      validateProject(p);
      expect(fmtAttrs(p)).toEqual({ fontFamily, fontSize, color: null });
    }
});

it.each([5, "", "x".repeat(201), null])("rejects an invalid project origin %j", (originId) => {
  expect(() => validateProject({ ...newProject("Copy"), originId })).toThrow();
});

it("uses the original project id across copies and the local id for older projects", () => {
  const p = newProject("Copy");
  expect(projectOrigin(p)).toBe(p.id);
  const copy = { ...p, originId: "x".repeat(200) };
  validateProject(copy);
  expect(projectOrigin(copy)).toBe(copy.originId);
});

function withLostAnchor(overrides: Record<string, unknown>) {
  const p = newProject("Comments");
  return { ...p, annotations: [{
    id: "comment-1", entryId: p.order[0], quote: "this", text: "Resolve later",
    resolved: false, createdAt: p.createdAt, kind: "comment",
    anchor: { version: 1, from: 6, to: 6, entryRevision: 8, prefix: "Keep ", suffix: ".",
      status: "detached", lost: true, ...overrides },
  }] };
}

it.each([{ lost: "yes" }, { lost: false }, { lost: null }, { to: 10 }, { status: "ambiguous" },
  { status: "attached", to: 10 }])("rejects an invalid lost anchor %j", (overrides) => {
  expect(() => validateProject(withLostAnchor(overrides))).toThrow("Invalid annotations.");
});

it("accepts a lost point and older detached ranges without a lost flag", () => {
  expect(() => validateProject(withLostAnchor({}))).not.toThrow();
  expect(() => validateProject(withLostAnchor({ lost: undefined, to: 10 }))).not.toThrow();
});
