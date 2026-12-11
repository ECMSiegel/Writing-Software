import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { createHash } from "node:crypto";
import type { JSONContent } from "@tiptap/core";
import { entry } from "../model";
import { defaultDocumentSettings, sourceKinds } from "../research/types";
import type { Footnote, Source } from "../research/types";
import { documentBlocks, type ExportProject } from "./document";
import { exportDocx } from "./docx";
import { exportPdf } from "./pdf";
import { createExportFixture } from "./export-fixtures";

// AP-G guard (0.6.0, Decision 20): today's Chicago export output, recorded before any APA work.
// Waves 0 and 2 keep this snapshot unchanged. Only card AP-G and the coordinator ever write it
// (never run this test with -u anywhere else).

const DATE = "2026-01-01T00:00:00.000Z";

/** Ids and dates in a new project are random; fix them so the recording is repeatable. */
function steady(p: ExportProject): ExportProject {
  p.id = "fixture-project";
  p.createdAt = DATE;
  p.updatedAt = DATE;
  p.entries.forEach((e, i) => {
    e.id = `fixture-entry-${i + 1}`;
    e.updatedAt = DATE;
  });
  p.order = p.entries.map((e) => e.id);
  return p;
}

function withTitlePage(p: ExportProject): ExportProject {
  const title = entry("section", "Title page");
  title.content = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "A Study of Examples" }] }],
  };
  p.entries.unshift(title);
  return steady(p);
}

function projectA(): ExportProject {
  return steady(createExportFixture());
}

function projectB(): ExportProject {
  const p = createExportFixture();
  p.templateId = "chicago";
  p.documentSettings = {
    ...p.documentSettings,
    pageNumbers: true,
    pageNumberStyle: "n-of-total",
    toc: true,
  };
  return withTitlePage(p);
}

function projectC(): ExportProject {
  const p = projectB();
  p.documentSettings = { ...p.documentSettings, notes: "end" };
  return p;
}

// Chapter, thesis, newspaper, interview and media carry the fields their builders in
// src/research/chicago/ need (values copied from src/research/citationFixtures.test.ts),
// so real full, short and bibliography text is recorded, not the manual-note placeholder.
// Report, conference and other now have builders too (CH-9, CH-10, CH-14) and record real text from the fields below.
const kindFields: Record<(typeof sourceKinds)[number], Partial<Source>> = {
  book: { publisher: "Harbor Press", year: "2019" },
  journal: { journal: "Journal of Examples", volume: "12", issue: "3", pages: "45-67", year: "2020" },
  website: { website: "Example Site", url: "https://example.org/page", accessed: "2025-03-04", year: "2021" },
  chapter: {
    title: "Mapping Estuaries",
    authors: [],
    creators: [
      { role: "author", given: "Mina", family: "Chen" },
      { role: "editor", given: "Ravi", family: "Patel" },
    ],
    container: "Coastal Methods",
    publisher: "Harbor Press",
    year: "2024",
    pages: "10–25",
  },
  thesis: {
    title: "Listening to Cities: Harbor Cases",
    shortTitle: "Listening",
    authors: [],
    creators: [{ role: "author", given: "Rafael", family: "Ortiz" }],
    institution: "Lakeside University",
    year: "2024",
    cslData: { type: "thesis", genre: "PhD diss.", archive: "ProQuest", archive_location: "9876543" },
  },
  report: { institution: "Institute of Examples", year: "2016" },
  conference: { event: "Conference on Examples", year: "2015" },
  newspaper: {
    title: "A New Ferry Line",
    shortTitle: "Ferry Line",
    authors: [],
    creators: [{ role: "author", given: "Maya", family: "Rao" }],
    container: "Harbor Daily",
    publishedDate: "2025-05-06",
    url: "https://example.org/ferry-line",
    cslData: { type: "article-newspaper" },
  },
  interview: {
    title: "Listening to the Harbor",
    shortTitle: "Harbor",
    authors: [],
    creators: [
      { role: "author", given: "Nora", family: "Bell" },
      { role: "interviewer", given: "Eli", family: "Park" },
    ],
    container: "Civic Hour",
    publisher: "Public Radio",
    publishedDate: "2025-05-06",
    url: "https://example.org/audio",
    cslData: { type: "interview", medium: "audio", dimensions: "37:58" },
  },
  media: {
    title: "Tidal Futures",
    shortTitle: "Tidal Futures",
    authors: [],
    creators: [{ role: "author", given: "Ilan", family: "Mercer" }],
    event: "TED Talk",
    url: "https://example.org/talk",
    cslData: {
      type: "speech",
      genre: "TED Talk",
      "event-place": "Boston, MA",
      "event-date": { "date-parts": [[2025, 4]] },
      medium: "video",
      dimensions: "9 min., 15 sec.",
    },
  },
  other: { year: "2012" },
};

function projectD(): ExportProject {
  const p = createExportFixture();
  p.templateId = "chicago";
  p.documentSettings = { ...defaultDocumentSettings, bibliography: true };
  const sources: Source[] = sourceKinds.map((kind, i) => ({
    id: `src-${kind}`,
    kind,
    title: `Title of the ${kind} ${i + 1}`,
    authors: [`Author${i + 1} Family${i + 1}`],
    ...kindFields[kind],
  }));
  // A book with a publisher and no year.
  sources.push({ id: "src-noyear", kind: "book", title: "A Book Without a Year", authors: ["Nia Okoye"], publisher: "Quiet Press" });
  // Seven authors.
  sources.push({
    id: "src-seven",
    kind: "journal",
    title: "Seven Authors Wrote This",
    authors: ["Ann One", "Ben Two", "Cy Three", "Di Four", "Ed Five", "Flo Six", "Gus Seven"],
    journal: "Journal of Crowds",
    volume: "3",
    year: "2023",
  });
  // A website with a site name and no author.
  sources.push({ id: "src-site", kind: "website", title: "A Page With No Author", authors: [], website: "Plain Site", url: "https://example.com/plain", accessed: "2025-01-02" });

  const footnotes: Footnote[] = [];
  const paragraphs: JSONContent[] = [];
  const cite = (id: string, text: string, sourceId?: string, locator?: string) => {
    footnotes.push({ id, text, ...(sourceId ? { sourceId } : {}), ...(locator ? { locator } : {}) });
    return { type: "footnoteReference", attrs: { id } } as JSONContent;
  };
  for (const s of sources) {
    // Cited twice: the first is a full note, the second a short note.
    paragraphs.push({
      type: "paragraph",
      content: [
        { type: "text", text: `Claim about ${s.title}.` },
        cite(`fn-${s.id}-1`, "", s.id),
        { type: "text", text: " And again." },
        cite(`fn-${s.id}-2`, "", s.id),
      ],
    });
  }
  paragraphs.push({
    type: "paragraph",
    content: [
      { type: "text", text: "With a page." },
      cite("fn-locator", "", "src-book", "42"),
      { type: "text", text: " Free text." },
      cite("fn-free", "A note with only words and no source."),
    ],
  });
  // autoShortNotes makes every repeat cite of a source a short note (resolveNoteForms).
  p.research = { sources, notes: [], footnotes, autoShortNotes: true };
  p.entries[0].content = { type: "doc", content: paragraphs };
  return steady(p);
}

async function wordParts(p: ExportProject): Promise<Record<string, string>> {
  const zip = await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer());
  const out: Record<string, string> = {};
  for (const name of Object.keys(zip.files).sort()) {
    const f = zip.files[name];
    if (f.dir || name.startsWith("docProps/")) continue;
    if (/\.(png|jpe?g|gif|ttf|otf|woff2?|bin)$/i.test(name)) continue;
    out[name] = await f.async("string");
  }
  return out;
}

async function pdfHash(p: ExportProject): Promise<string> {
  const bytes = async () => new Uint8Array(await (await exportPdf(p)).arrayBuffer());
  const hex = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
  const a = await bytes();
  const b = await bytes();
  if (hex(a) === hex(b)) return hex(a);
  const strip = (x: Uint8Array) =>
    Buffer.from(x)
      .toString("latin1")
      .replace(/\/CreationDate \([^)]*\)/g, "")
      .replace(/\/ModDate \([^)]*\)/g, "")
      .replace(/\/ID \[[^\]]*\]/g, "");
  const sa = createHash("sha256").update(strip(a), "latin1").digest("hex");
  const sb = createHash("sha256").update(strip(b), "latin1").digest("hex");
  expect(sa).toBe(sb);
  return sa;
}

describe("Chicago exports stay as recorded", () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:00Z") });
  });
  afterAll(() => {
    vi.useRealTimers();
  });
  const projects: [string, () => ExportProject][] = [
    ["a: fixture as is", projectA],
    ["b: chicago, page numbers, toc, title page", projectB],
    ["c: as b with endnotes", projectC],
    ["d: every source kind, cited twice", projectD],
  ];
  for (const [name, make] of projects) {
    it(`${name}: documentBlocks`, () => {
      expect(JSON.stringify(documentBlocks(make()), null, 1)).toMatchSnapshot();
    });
    it(`${name}: Word parts`, async () => {
      expect(await wordParts(make())).toMatchSnapshot();
    }, 120_000);
    it(`${name}: PDF hash`, async () => {
      expect(await pdfHash(make())).toMatchSnapshot();
    }, 120_000);
  }
});
