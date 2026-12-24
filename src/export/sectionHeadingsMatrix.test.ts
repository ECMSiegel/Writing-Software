import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { createHash } from "node:crypto";
import type { JSONContent } from "@tiptap/core";
import { entry, newProject, textOf } from "../model";
import { contentsOf } from "../organization/contents";
import { defaultDocumentSettings } from "../research/types";
import { withApaFormatting } from "./apaExport";
import { documentBlocks, type Block, type ExportProject } from "./document";
import { createEndnoteBlocks } from "./document/notes";
import { contentsEntries } from "./document/toc";
import { exportDocx } from "./docx";
import { exportPdf } from "./pdf";
import { createExportFixture } from "./export-fixtures";
import { projectMarkdown, projectPlainText } from "./textExport";
import { typstData } from "./typst/data";
import type { FontPlan } from "./typst/types";
import { bookFixture } from "./wordFixtures";
import { wordParts } from "./wordParts";

// Section names live in the sidebar only: no engine prints one, and a stored `sectionHeadings` (the old "Section
// headings" switch), absent, on or off, changes nothing in Word, Classic or Typst.

// The APA engine runs on the main thread in the unit tests (fixture H).
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const DATE = "2026-01-01T00:00:00.000Z";

/** Ids and dates in a new project are random; fix them so the output is repeatable (chicagoUnchanged.test.ts's,
 *  plus the body-start id, which names an entry). */
function steady(p: ExportProject): ExportProject {
  const renamed = new Map<string, string>();
  p.id = "fixture-project";
  p.createdAt = DATE;
  p.updatedAt = DATE;
  p.entries.forEach((e, i) => {
    renamed.set(e.id, `fixture-entry-${i + 1}`);
    e.id = `fixture-entry-${i + 1}`;
    e.updatedAt = DATE;
  });
  p.order = p.entries.map((e) => e.id);
  const end = p.documentSettings?.frontMatterEnd;
  if (end) p.documentSettings = { ...p.documentSettings, frontMatterEnd: renamed.get(end) ?? end };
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

const text = (t: string): JSONContent => ({ type: "text", text: t });
const para = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const heading = (level: number, t: string): JSONContent => ({ type: "heading", attrs: { level }, content: [text(t)] });
const note = (id: string): JSONContent => ({ type: "footnoteReference", attrs: { id } });
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

/** createExportFixture with contents on, plus: a section whose authored heading and first paragraph read exactly its
 *  title, a second section with the same title (holding a note), an empty section and a section under a custom header. */
function fixtureA(): ExportProject {
  const p = createExportFixture();
  p.documentSettings = { ...p.documentSettings, toc: true };
  const field = entry("section", "Field notes");
  field.content = doc(heading(1, "Field notes"), para(text("Field notes")), para(text("Body text under the field notes.")));
  const again = entry("section", "Field notes");
  again.content = doc(para(text("A second section with the same title."), note("field-note")));
  const empty = entry("section", "Empty section");
  const appendix = entry("section", "Appendix A");
  appendix.group = "g-appendix";
  appendix.content = doc(para(text("Text under a custom header.")));
  p.groups = [{ id: "g-appendix", title: "Appendix" }];
  p.entries.push(field, again, empty, appendix);
  p.research!.footnotes.push({ id: "field-note", text: "A free note in the second Field notes section." });
  return p;
}

/** A title-page (Chicago) project with contents on and `body` as its one body section. */
function titlePageProject(title: string, body: JSONContent, settings: ExportProject["documentSettings"] = {}): ExportProject {
  const p = newProject(title);
  p.templateId = "chicago";
  p.entries[0].content = body;
  p.documentSettings = { ...defaultDocumentSettings, toc: true, ...settings };
  return p;
}

const FIXTURES: Record<string, () => ExportProject> = {
  "A no title page": () => steady(fixtureA()),
  "B Chicago title page": () => {
    const p = fixtureA();
    p.templateId = "chicago";
    p.documentSettings = { ...p.documentSettings, pageNumbers: true, pageNumberStyle: "n-of-total", toc: true };
    return withTitlePage(p);
  },
  "C roman front matter, endnotes": () => steady(bookFixture()),
  "D one authored level 1 heading": () =>
    withTitlePage(titlePageProject("Matrix D", doc(heading(1, "An authored heading"), para(text("Body text."))))),
  "E notes only": () => {
    const p = titlePageProject("Matrix E", doc(para(text("Body with an endnote."), note("n-1"))), { notes: "end" });
    p.research = { sources: [], notes: [], footnotes: [{ id: "n-1", text: "The one endnote." }] };
    return withTitlePage(p);
  },
  "F bibliography only": () => {
    const p = titlePageProject("Matrix F", doc(para(text("Body citing a source."), note("fn-1"))), { notes: "foot", bibliography: true });
    p.research = {
      sources: [{ id: "src-1", kind: "book", title: "Example Book", authors: ["Jane Smith"], publisher: "Press", year: "2024" }],
      notes: [],
      footnotes: [{ id: "fn-1", text: "", sourceId: "src-1", locator: "12" }],
    };
    return withTitlePage(p);
  },
  "G truly empty contents": () => {
    const p = titlePageProject("Matrix G", doc(para(text("Body only."))), { notes: "foot" });
    p.research = { sources: [], notes: [], footnotes: [] };
    return withTitlePage(p);
  },
  "H A with APA": () => {
    const p = fixtureA();
    p.research = { ...p.research!, citationStyle: "apa" };
    return steady(p);
  },
  "I A with per-section endnotes": () => {
    const p = fixtureA();
    p.documentSettings = { ...p.documentSettings, notes: "end", noteNumbering: "per-section" };
    return steady(p);
  },
};

type Variant = "absent" | "on" | "off";
/** The same project (same revision) with the export setting absent, true or false. */
function variant(make: () => ExportProject, v: Variant): ExportProject {
  const p = structuredClone(make());
  const s = { ...p.documentSettings } as Record<string, unknown>;
  delete s.sectionHeadings;
  if (v !== "absent") s.sectionHeadings = v === "on";
  p.documentSettings = s as ExportProject["documentSettings"];
  return p;
}

/** The section names nobody typed on a page: a file that holds one took it from the sidebar. */
function sidebarNames(p: ExportProject): string[] {
  const typed = p.entries.map((e) => textOf(e.content)).join("\n");
  return p.entries.map((e) => e.title).filter((title) => !typed.includes(title));
}

const PLAN: FontPlan = { body: "", mono: "Courier New", runFamily: () => null };

/** Classic PDF's drawing input: the body blocks, plus the endnote blocks when notes are endnotes (pdf/index.ts). */
function classicInput(p: ExportProject): Block[] {
  const d = documentBlocks(p);
  const titles = Object.fromEntries(p.entries.map((e) => [e.id, e.title]));
  return d.settings.notes === "end" ? [...d.blocks, ...createEndnoteBlocks(d.notes, titles, d.settings.noteNumbering)] : d.blocks;
}

/**
 * The docx library numbers bookmarks (`_Toc<n>` and their `w:id`) from a counter it keeps for the whole session, so two
 * exports of one project in one session differ only in those numbers. They are renumbered in order of first use,
 * across the file's parts, before anything is compared.
 */
function renumberBookmarks(parts: Record<string, string>): Record<string, string> {
  const ids = new Map<string, string>();
  const id = (n: string) => ids.get(n) ?? (ids.set(n, String(ids.size + 1)), ids.get(n)!);
  return Object.fromEntries(
    Object.entries(parts).map(([key, xml]) => [
      key,
      xml
        .replace(/(<w:bookmark(?:Start|End)\b[^>]*?w:id=")(\d+)"/g, (_, pre: string, n: string) => `${pre}${id(n)}"`)
        .replace(/_Toc(\d+)/g, (_, n: string) => `_Toc${id(n)}`),
    ]),
  );
}

async function wordFiles(p: ExportProject) {
  const blob = await exportDocx(p);
  const parts = await wordParts(blob);
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const footer1 = (await zip.file("word/footer1.xml")?.async("string")) ?? "";
  return renumberBookmarks({ ...parts, footer1 }) as typeof parts & { footer1: string };
}

/** chicagoUnchanged.test.ts's pdfHash, the strip part only (never the raw-bytes shortcut). */
async function pdfStripped(p: ExportProject): Promise<string> {
  const bytes = new Uint8Array(await (await exportPdf(p)).arrayBuffer());
  const stripped = Buffer.from(bytes)
    .toString("latin1")
    .replace(/\/CreationDate \([^)]*\)/g, "")
    .replace(/\/ModDate \([^)]*\)/g, "")
    .replace(/\/ID \[[^\]]*\]/g, "");
  return createHash("sha256").update(stripped, "latin1").digest("hex");
}

type Outputs = {
  word: Awaited<ReturnType<typeof wordFiles>>;
  pdf: string;
  typst: string;
  classic: Block[];
  markdown: string;
  plain: string;
};
async function outputs(p: ExportProject): Promise<Outputs> {
  const formatted = await withApaFormatting(p);
  return {
    word: await wordFiles(p),
    pdf: await pdfStripped(p),
    typst: JSON.stringify(typstData(formatted, new Map(), PLAN).data),
    classic: classicInput(formatted),
    markdown: projectMarkdown(formatted),
    plain: projectPlainText(formatted),
  };
}

const hasTocField = (xml: string) => /<w:instrText[^>]*>\s*TOC\s/.test(xml);

/** Whether the Typst data holds a contents block. */
const hasTypstContents = (typst: string) => typst.includes('{"kind":"contents"}');

describe("Section names, the export matrix", () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:00Z") });
  });
  afterAll(() => {
    vi.useRealTimers();
  });

  const cache = new Map<string, Promise<Outputs>>();
  const out = (name: string, v: Variant | "absent-again") =>
    cache.get(`${name}:${v}`) ??
    (cache.set(`${name}:${v}`, outputs(variant(FIXTURES[name], v === "absent-again" ? "absent" : v))), cache.get(`${name}:${v}`)!);

  for (const name of Object.keys(FIXTURES)) {
    describe(name, () => {
      it("Word, Classic PDF and Typst: stable, and the same with the old switch absent, on and off", async () => {
        const [a, ...others] = await Promise.all([out(name, "absent"), out(name, "absent-again"), out(name, "on"), out(name, "off")]);
        for (const [i, o] of others.entries()) {
          const which = ["absent again", "on", "off"][i];
          expect(o.word, `Word parts, ${which}`).toEqual(a.word);
          expect(o.pdf, `Classic PDF, ${which}`).toBe(a.pdf);
          expect(o.typst, `Typst data, ${which}`).toBe(a.typst);
        }
      });
      it("Word, Classic PDF and Typst hold no section name", async () => {
        const names = sidebarNames(FIXTURES[name]());
        expect(names.length, "the fixture has a name of its own").toBeGreaterThan(0);
        const { word, classic, typst } = await out(name, "on");
        for (const title of names)
          for (const file of [JSON.stringify(word), JSON.stringify(classic), typst]) expect(file).not.toContain(title);
      });
      it("Markdown and plain text bytes: absent twice equal, absent = on", async () => {
        const [a, again, on] = await Promise.all([out(name, "absent"), out(name, "absent-again"), out(name, "on")]);
        expect(again.markdown, "Markdown baseline is stable").toBe(a.markdown);
        expect(again.plain, "plain text baseline is stable").toBe(a.plain);
        expect(on.markdown, "Markdown absent = on").toBe(a.markdown);
        expect(on.plain, "plain text absent = on").toBe(a.plain);
      });
    });
  }

  // The Export box greys its Contents tick when no heading is typed (exportRows.ts): then nothing is listed.
  it.each([
    ["D one authored level 1 heading", true],
    ["E notes only", false],
    ["F bibliography only", false],
    ["G truly empty contents", false],
  ])("%s: contents %s, as the Export box's tick says", async (name, want) => {
    const { classic } = await out(name, "absent");
    expect(contentsEntries(classic, { list: "Bibliography" }).length > 0).toBe(want);
    expect(contentsEntries(classic, { list: "Bibliography", notes: true }).length > 0).toBe(want);
    expect(contentsOf(FIXTURES[name]()).length > 0).toBe(want);
  });
  it.each([
    ["D one authored level 1 heading", true],
    ["G truly empty contents", false],
  ])("%s: Word and Typst draw a contents: %s", async (name, want) => {
    const { word, typst } = await out(name, "absent");
    expect(hasTocField(word.document)).toBe(want);
    expect(hasTypstContents(typst)).toBe(want);
  });
});
