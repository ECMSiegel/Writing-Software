import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { createHash } from "node:crypto";
import type { JSONContent } from "@tiptap/core";
import { entry } from "../model";
import { defaultDocumentSettings } from "../research/types";
import type { Footnote, Source } from "../research/types";
import { documentBlocks, type ExportProject } from "./document";
import { exportDocx } from "./docx";
import { exportPdf } from "./pdf";
import { withApaFormatting } from "./apaExport";
import { projectMarkdown, projectPlainText } from "./textExport";
import { createExportFixture } from "./export-fixtures";
import { requestApa } from "../research/apa/runner";

// AP-22 guard (0.6.0): a Chicago project never reaches the APA code, and saying "chicago" out loud
// (`research.citationStyle: "chicago"`) gives the very same exports as saying nothing.
// The runner and the engine are replaced by spies: any call, or any load of the engine, fails the test.

const apa = vi.hoisted(() => ({ engineLoads: 0 }));
vi.mock("../research/apa/runner", () => ({ requestApa: vi.fn(), latestApa: vi.fn() }));
vi.mock("../research/apa/apaEngine", () => {
  apa.engineLoads++;
  return { formatApa: vi.fn() };
});

const DATE = "2026-01-01T00:00:00.000Z";
type Style = undefined | "chicago";

function steady(p: ExportProject, style: Style): ExportProject {
  p.id = "fixture-project";
  p.createdAt = DATE;
  p.updatedAt = DATE;
  p.entries.forEach((e, i) => {
    e.id = `fixture-entry-${i + 1}`;
    e.updatedAt = DATE;
  });
  p.order = p.entries.map((e) => e.id);
  if (style) p.research = { ...p.research!, citationStyle: style };
  return p;
}

function projectA(style: Style): ExportProject {
  return steady(createExportFixture(), style);
}

function projectB(style: Style): ExportProject {
  const p = createExportFixture();
  p.templateId = "chicago";
  p.documentSettings = { ...p.documentSettings, pageNumbers: true, pageNumberStyle: "n-of-total", toc: true };
  const title = entry("section", "Title page");
  title.content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "A Study of Examples" }] }] };
  p.entries.unshift(title);
  return steady(p, style);
}

function projectBWithEndnotes(style: Style): ExportProject {
  const p = projectB(style);
  p.documentSettings = { ...p.documentSettings, notes: "end" };
  return p;
}

const kindFields: Partial<Record<Source["kind"], Partial<Source>>> = {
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
  newspaper: {
    title: "A New Ferry Line",
    authors: [],
    creators: [{ role: "author", given: "Maya", family: "Rao" }],
    container: "Harbor Daily",
    publishedDate: "2025-05-06",
    url: "https://example.org/ferry-line",
    cslData: { type: "article-newspaper" },
  },
};

/** Four kinds of source, each cited twice (full, then short), a locator and a free note, with a bibliography. */
function projectD(style: Style): ExportProject {
  const p = createExportFixture();
  p.templateId = "chicago";
  p.documentSettings = { ...defaultDocumentSettings, bibliography: true };
  const sources: Source[] = (Object.keys(kindFields) as Source["kind"][]).map((kind, i) => ({
    id: `src-${kind}`,
    kind,
    title: `Title of the ${kind} ${i + 1}`,
    authors: [`Author${i + 1} Family${i + 1}`],
    ...kindFields[kind],
  }));
  sources.push({ id: "src-site", kind: "website", title: "A Page With No Author", authors: [], website: "Plain Site", url: "https://example.com/plain", accessed: "2025-01-02" });
  const footnotes: Footnote[] = [];
  const cite = (id: string, text: string, sourceId?: string, locator?: string) => {
    footnotes.push({ id, text, ...(sourceId ? { sourceId } : {}), ...(locator ? { locator } : {}) });
    return { type: "footnoteReference", attrs: { id } } as JSONContent;
  };
  const paragraphs: JSONContent[] = sources.map((s) => ({
    type: "paragraph",
    content: [
      { type: "text", text: `Claim about ${s.title}.` },
      cite(`fn-${s.id}-1`, "", s.id),
      { type: "text", text: " And again." },
      cite(`fn-${s.id}-2`, "", s.id),
    ],
  }));
  paragraphs.push({
    type: "paragraph",
    content: [
      { type: "text", text: "With a page." },
      cite("fn-locator", "", "src-book", "42"),
      { type: "text", text: " Free text." },
      cite("fn-free", "A note with only words and no source."),
    ],
  });
  p.research = { sources, notes: [], footnotes, autoShortNotes: true };
  p.entries[0].content = { type: "doc", content: paragraphs };
  return steady(p, style);
}

async function wordParts(p: ExportProject): Promise<Record<string, string>> {
  const zip = await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer());
  const out: Record<string, string> = {};
  for (const name of Object.keys(zip.files).sort()) {
    const f = zip.files[name];
    if (f.dir || name.startsWith("docProps/")) continue;
    if (/\.(png|jpe?g|gif|ttf|otf|woff2?|bin)$/i.test(name)) continue;
    // The Word writer numbers its bookmarks and contents anchors with counters that live as long as the process: only those numbers differ.
    out[name] = (await f.async("string"))
      .replace(/(<w:bookmark(?:Start|End)\b[^>]*?\bw:id=")\d+"/g, '$1#"')
      .replace(/_Toc\d+/g, "_Toc#");
  }
  return out;
}

async function pdfHash(p: ExportProject): Promise<string> {
  const bytes = new Uint8Array(await (await exportPdf(p)).arrayBuffer());
  const strip = Buffer.from(bytes)
    .toString("latin1")
    .replace(/\/CreationDate \([^)]*\)/g, "")
    .replace(/\/ModDate \([^)]*\)/g, "")
    .replace(/\/ID \[[^\]]*\]/g, "");
  return createHash("sha256").update(strip, "latin1").digest("hex");
}

async function everything(p: ExportProject) {
  const formatted = await withApaFormatting(p);
  return {
    sameObject: formatted === p,
    blocks: JSON.stringify(documentBlocks(p), null, 1),
    word: await wordParts(p),
    pdf: await pdfHash(p),
    markdown: projectMarkdown(formatted),
    plain: projectPlainText(formatted),
  };
}

describe("a Chicago project with the style said out loud exports exactly as one with none", () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:00Z") });
  });
  afterAll(() => {
    vi.useRealTimers();
  });
  const projects: [string, (style: Style) => ExportProject][] = [
    ["a: fixture as is", projectA],
    ["b: chicago, page numbers, toc, title page", projectB],
    ["c: as b with endnotes", projectBWithEndnotes],
    ["d: four kinds of source cited twice, locator, free note", projectD],
  ];
  for (const [name, make] of projects) {
    it(`${name}: model, Word parts, PDF, Markdown and plain text are identical`, async () => {
      const without = await everything(make(undefined));
      const said = await everything(make("chicago"));
      expect(without.sameObject).toBe(true);
      expect(said.sameObject).toBe(true);
      expect(said.markdown).toBe(without.markdown);
      expect(said.plain).toBe(without.plain);
      expect(said.blocks).toBe(without.blocks);
      expect(said.word).toEqual(without.word);
      expect(said.pdf).toBe(without.pdf);
      // The fixtures are real: the list and the notes are in the output being compared.
      expect(without.markdown).toContain("Bibliography");
      expect(without.markdown).not.toContain("References");
    }, 120_000);
  }

  it("never asked the APA runner, and never loaded the APA engine", () => {
    expect(vi.mocked(requestApa)).not.toHaveBeenCalled();
    expect(apa.engineLoads).toBe(0);
  });
});
