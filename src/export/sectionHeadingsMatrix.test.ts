import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { createHash } from "node:crypto";
import type { JSONContent } from "@tiptap/core";
import { entry, newProject } from "../model";
import { projectLayout } from "../layoutTraits";
import { defaultDocumentSettings } from "../research/types";
import { withApaFormatting } from "./apaExport";
import { documentBlocks, type Block, type ExportProject } from "./document";
import { createEndnoteBlocks } from "./document/notes";
import { tocEntries } from "./document/toc";
import { exportDocx } from "./docx";
import { exportPdf } from "./pdf";
import { createExportFixture } from "./export-fixtures";
import { projectMarkdown, projectPlainText } from "./textExport";
import { typstData } from "./typst/data";
import type { FontPlan, TypstBlock } from "./typst/types";
import { bookFixture } from "./wordFixtures";
import { wordParts } from "./wordParts";

// RD-11 (0.7.0, review B8): the minimum export matrix for the two "Section headings" settings.
// Absent equals on (same revision, every engine); off removes only the generated section titles; Word keeps its
// sections, numbering and footer; each engine's contents follows its own code (Default 18). No product code changes.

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
  // F is a title-page project too: without one, every engine draws the project title as a level 1 heading, so the
  // contents would never be empty and F could not be "bibliography only".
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

/** The section-title lines Markdown and plain text write when headings are on: every section's, title page included. */
function textTitles(p: ExportProject): string[] {
  return p.order.map((id) => p.entries.find((e) => e.id === id && e.kind === "section")).filter((e) => !!e).map((e) => e!.title);
}

/** The section titles the body draws when headings are on, in order (none over a title page, none when empty). */
function generatedTitles(p: ExportProject): string[] {
  const layout = projectLayout(p);
  return p.order
    .map((id) => p.entries.find((e) => e.id === id && e.kind === "section"))
    .filter((e, i): e is NonNullable<typeof e> => !!e && !(layout.titlePage && i === 0) && !!e.title.trim())
    .map((e) => e.title);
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
  typstBlocks: TypstBlock[];
  classic: Block[];
  markdown: string;
  plain: string;
};
async function outputs(p: ExportProject): Promise<Outputs> {
  const formatted = await withApaFormatting(p);
  const typst = typstData(formatted, new Map(), PLAN).data;
  return {
    word: await wordFiles(p),
    pdf: await pdfStripped(p),
    typst: JSON.stringify(typst),
    typstBlocks: typst.blocks,
    classic: classicInput(formatted),
    markdown: projectMarkdown(formatted),
    plain: projectPlainText(formatted),
  };
}

/** Word paragraphs outside the contents field, as "style|text" (bookmarks and other markup left out). */
function wordParagraphs(xml: string): string[] {
  const body = xml.replace(/<w:sdt>[\s\S]*?<\/w:sdt>/g, "");
  return [...body.matchAll(/<w:p(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/w:p>)/g)].map((m) => {
    const inner = m[1] ?? "";
    const style = inner.match(/<w:pStyle w:val="([^"]+)"/)?.[1] ?? "";
    const t = [...inner.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((r) => r[1]).join("");
    return `${style}|${t}`;
  });
}
/** The contents field's entry lines (Word's cached text, page numbers left out). */
function wordContents(xml: string): string[] {
  const sdt = xml.match(/<w:sdt>[\s\S]*?<\/w:sdt>/)?.[0] ?? "";
  return wordParagraphs(sdt.replace(/^<w:sdt>|<\/w:sdt>$/g, ""))
    .filter((line) => /^TOC[12]\|/.test(line))
    .map((line) => line.replace(/\d+$/, "").trim());
}
const hasTocField = (xml: string) => /<w:instrText[^>]*>\s*TOC\s/.test(xml);

/**
 * True when `off` is `on` with exactly the `titles` taken out, in order, and nothing else changed or moved.
 * `isTitle(item, title)` says whether an item of `on` is the generated title `title`.
 */
function removedExactly<T>(
  on: T[],
  off: T[],
  titles: string[],
  isTitle: (item: T, title: string) => boolean,
  /** Items of the contents itself, which may go too where the whole contents goes (Default 18). */
  isContents: (item: T) => boolean = () => false,
): string {
  const same = (a: T, b: T) => JSON.stringify(a) === JSON.stringify(b);
  let j = 0;
  let k = 0;
  for (let i = 0; i < on.length; i++) {
    if (j < off.length && same(on[i], off[j])) j++;
    else if (k < titles.length && isTitle(on[i], titles[k])) k++;
    else if (isContents(on[i])) continue;
    else return `on[${i}] ${JSON.stringify(on[i]).slice(0, 160)} is neither off[${j}] nor the title "${titles[k] ?? "(none left)"}"`;
  }
  if (j !== off.length) return `off has ${off.length - j} more item(s) from off[${j}]: ${JSON.stringify(off[j]).slice(0, 160)}`;
  if (k !== titles.length) return `titles not removed: ${JSON.stringify(titles.slice(k))}`;
  return "ok";
}
const runText = (runs: { text?: string }[]) => runs.map((r) => r.text ?? "").join("");

describe("RD-11: Section headings, the export matrix", () => {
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
      // Step 2: absent against true, every engine, the baseline made twice to show it is stable.
      it("Word parts (document, styles, settings, numbering, notes, core, footer1): absent twice equal, absent = on", async () => {
        const [a, again, on] = await Promise.all([out(name, "absent"), out(name, "absent-again"), out(name, "on")]);
        expect(again.word, "the baseline is stable").toEqual(a.word);
        expect(on.word, "absent = on").toEqual(a.word);
      });
      it("Classic PDF (dates and /ID stripped): absent twice equal, absent = on", async () => {
        const [a, again, on] = await Promise.all([out(name, "absent"), out(name, "absent-again"), out(name, "on")]);
        expect(again.pdf, "the baseline is stable").toBe(a.pdf);
        expect(on.pdf, "absent = on").toBe(a.pdf);
      });
      it("Typst input JSON: absent twice equal, absent = on", async () => {
        const [a, again, on] = await Promise.all([out(name, "absent"), out(name, "absent-again"), out(name, "on")]);
        expect(again.typst, "the baseline is stable").toBe(a.typst);
        expect(on.typst, "absent = on").toBe(a.typst);
      });
      it("Markdown and plain text bytes: absent twice equal, absent = on", async () => {
        const [a, again, on] = await Promise.all([out(name, "absent"), out(name, "absent-again"), out(name, "on")]);
        expect(again.markdown, "Markdown baseline is stable").toBe(a.markdown);
        expect(again.plain, "plain text baseline is stable").toBe(a.plain);
        expect(on.markdown, "Markdown absent = on").toBe(a.markdown);
        expect(on.plain, "plain text absent = on").toBe(a.plain);
      });

      // Step 3: off takes out the generated section titles and nothing else, in every engine's terms.
      it("off removes only the generated section titles (Classic input, Typst blocks, Word paragraphs and contents, Markdown, plain text)", async () => {
        const [on, off] = await Promise.all([out(name, "on"), out(name, "off")]);
        const p = FIXTURES[name]();
        const titles = generatedTitles(p);
        const apa = projectLayout(p).headingLook === "apa";
        expect(titles.length, "the fixture draws at least one section title").toBeGreaterThan(0);
        const classic = removedExactly(on.classic, off.classic, titles, (b, t) =>
          b.kind === "heading" && b.level === 2 && runText(b.runs) === t && b.align === (apa ? "center" : undefined));
        expect(classic, "Classic drawing input").toBe("ok");
        // Where the whole contents goes (G: its only entries were section titles), its own items go with it.
        const typstContentsGone = on.typstBlocks.some((b) => b.kind === "contents") && !off.typstBlocks.some((b) => b.kind === "contents");
        const wordContentsGone = hasTocField(on.word.document) && !hasTocField(off.word.document);
        const typst = removedExactly(on.typstBlocks, off.typstBlocks, titles, (b, t) =>
          b.kind === "heading" && b.level === 2 && runText(b.runs) === t, (b) => typstContentsGone && b.kind === "contents");
        expect(typst, "Typst blocks").toBe("ok");
        const word = removedExactly(wordParagraphs(on.word.document), wordParagraphs(off.word.document), titles, (line, t) => line === `Heading2|${t}`,
          (line) => wordContentsGone && (line === "TOCHeading|Contents" || line === "|"));
        expect(word, "Word body paragraphs").toBe("ok");
        if (hasTocField(off.word.document)) {
          const contents = removedExactly(wordContents(on.word.document), wordContents(off.word.document), titles, (line, t) => line === `TOC2|${t}`);
          expect(contents, "Word contents entries").toBe("ok");
        }
        const lines = textTitles(p);
        const md = removedExactly(on.markdown.split("\n\n"), off.markdown.split("\n\n"), lines, (part, t) => part === `## ${t}`);
        expect(md, "Markdown").toBe("ok");
        const plain = removedExactly(on.plain.split("\n\n"), off.plain.split("\n\n"), lines, (part, t) => part === `${t}\n${"-".repeat(Math.max(1, t.length))}`);
        expect(plain, "plain text").toBe("ok");
        // Markdown and plain text keep the project title, title-page fixtures included.
        expect(off.markdown.startsWith(`# ${p.title}\n\n`)).toBe(true);
        expect(off.plain.startsWith(`${p.title}\n${"=".repeat(p.title.length)}\n\n`)).toBe(true);
      });

      // Step 4: Word's structure does not move.
      it("off: Word keeps its sections, page numbering, first-page flag, footer and page breaks (less the contents' own break where it goes)", async () => {
        const [on, off] = await Promise.all([out(name, "on"), out(name, "off")]);
        const count = (xml: string, re: RegExp) => xml.match(re)?.length ?? 0;
        const breaks = (xml: string) => count(xml, /<w:br\b[^>]*w:type="page"/g) + count(xml, /<w:pageBreakBefore\b/g);
        expect(count(off.word.document, /<w:sectPr\b/g), "w:sectPr").toBe(count(on.word.document, /<w:sectPr\b/g));
        expect(off.word.document.match(/<w:pgNumType\b[^>]*\/>/g) ?? [], "w:pgNumType").toEqual(on.word.document.match(/<w:pgNumType\b[^>]*\/>/g) ?? []);
        expect(count(off.word.document, /<w:titlePg\b/g), "w:titlePg").toBe(count(on.word.document, /<w:titlePg\b/g));
        // The footer's fields and runs are the same; a field's cached result (the "of Y" total, which follows the
        // document's length) is compared apart and recorded.
        const fieldCodes = (xml: string) => xml.replace(/(<w:fldChar w:fldCharType="separate"\/>)[\s\S]*?(<w:fldChar w:fldCharType="end"\/>)/g, "$1$2");
        const cached = (xml: string) => [...xml.matchAll(/<w:fldChar w:fldCharType="separate"\/>([\s\S]*?)<w:fldChar w:fldCharType="end"\/>/g)].map((m) => m[1].replace(/<[^>]+>/g, ""));
        expect(fieldCodes(off.word.footer1), "word/footer1.xml, field results left out").toBe(fieldCodes(on.word.footer1));
        console.log(`${name}: footer1 byte-equal ${off.word.footer1 === on.word.footer1}; cached field results on ${JSON.stringify(cached(on.word.footer1))} off ${JSON.stringify(cached(off.word.footer1))}`);
        const contentsGone = hasTocField(on.word.document) && !hasTocField(off.word.document);
        expect(breaks(off.word.document), "page breaks").toBe(breaks(on.word.document) - (contentsGone ? 1 : 0));
      });
    });
  }

  // Fixture I: the grouped endnote labels stay in the structured exports; Markdown and plain text keep one flat Notes list.
  it("I: off keeps Word's, Typst's and Classic's grouped endnote labels, and one flat numbered Notes list in Markdown and plain text", async () => {
    const name = "I A with per-section endnotes";
    const [on, off] = await Promise.all([out(name, "on"), out(name, "off")]);
    const labels = (blocks: { kind: string; level?: number; runs?: { text: string }[] }[]) => {
      const at = blocks.findIndex((b) => b.kind === "heading" && b.level === 1 && runText(b.runs ?? []) === "Notes");
      return blocks.slice(at + 1).filter((b) => b.kind === "heading" && b.level === 2).map((b) => runText(b.runs ?? []));
    };
    expect(labels(off.classic), "Classic").toEqual(["Opening", "Field notes"]);
    expect(labels(off.classic)).toEqual(labels(on.classic));
    expect(labels(off.typstBlocks as never), "Typst").toEqual(["Opening", "Field notes"]);
    const wordTail = (xml: string) => {
      const lines = wordParagraphs(xml);
      return lines.slice(lines.indexOf("Heading1|Notes")).filter((l) => l.startsWith("Heading2|"));
    };
    expect(wordTail(off.word.document), "Word").toEqual(["Heading2|Opening", "Heading2|Field notes"]);
    const notesPart = (text: string, head: string) => text.slice(text.indexOf(head));
    expect(off.markdown.split("## Notes").length, "one Notes list").toBe(2);
    expect(notesPart(off.markdown, "## Notes"), "Markdown notes as on").toBe(notesPart(on.markdown, "## Notes"));
    expect(notesPart(off.markdown, "## Notes")).toMatch(/^## Notes\n\n\[\^1\]|^## Notes\n\n1/);
    expect(notesPart(off.plain, "Notes\n\n-----"), "plain notes as on").toBe(notesPart(on.plain, "Notes\n\n-----"));
    expect(notesPart(off.plain, "Notes\n\n-----")).toContain("1. ");
    expect(notesPart(off.plain, "Notes\n\n-----")).toContain("2. ");
  });

  // Step 5: off, the contents per engine (Default 18).
  const contents: [string, { word: boolean; typst: boolean; classic: boolean }][] = [
    ["D one authored level 1 heading", { word: true, typst: true, classic: true }],
    ["E notes only", { word: true, typst: true, classic: true }],
    ["F bibliography only", { word: true, typst: false, classic: false }],
    ["G truly empty contents", { word: false, typst: false, classic: false }],
  ];
  for (const [name, want] of contents) {
    it(`${name}: off, contents in Word ${want.word ? "yes" : "no"}, Typst ${want.typst ? "yes" : "no"}, Classic ${want.classic ? "yes" : "no"}`, async () => {
      const off = await out(name, "off");
      expect(hasTocField(off.word.document), "Word TOC field").toBe(want.word);
      expect(off.typstBlocks.some((b) => b.kind === "contents"), "Typst { kind: contents }").toBe(want.typst);
      expect(tocEntries(off.classic).length > 0, "Classic tocEntries of the drawn blocks").toBe(want.classic);
    });
  }
});
