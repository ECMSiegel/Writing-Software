import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { newProject, entry } from "../model";
import { defaultDocumentSettings } from "../research/types";
import { exportDocx } from "./docx";
import { para, text } from "./media-fixtures";
import { bookFixture } from "./wordFixtures";
import { wordParts } from "./wordParts";

// WD-9: when the layout code can lay the whole document out, the contents is written with its page numbers and
// the field is clean, so Word shows it without asking to update. When it cannot (or leaves a number blank), the
// file is exactly what it was: a dirty field with no numbers.
const layout = vi.hoisted(() => ({ blankLast: false, layoutCalls: 0, estimateCalls: 0 }));
vi.mock("docx/layout", async (importOriginal) => {
  const real = await importOriginal<typeof import("docx/layout")>();
  return {
    ...real,
    layoutDocument: (...args: Parameters<typeof real.layoutDocument>) => {
      layout.layoutCalls += 1;
      return real.layoutDocument(...args);
    },
    estimatePageNumbers: ((...args: Parameters<typeof real.estimatePageNumbers>) => {
      layout.estimateCalls += 1;
      const out = real.estimatePageNumbers(...args);
      if (!layout.blankLast) return out;
      const keys = [...out.bookmarks.keys()].filter((key) => key.startsWith("_Toc"));
      const drop = keys[keys.length - 1];
      return {
        ...out,
        bookmarks: new Map([...out.bookmarks].filter(([key]) => key !== drop)),
        bookmarkPageNumbers: new Map([...(out.bookmarkPageNumbers ?? [])].filter(([key]) => key !== drop)),
      };
    }) as typeof real.estimatePageNumbers,
  };
});

beforeEach(() => {
  layout.blankLast = false;
  layout.layoutCalls = 0;
  layout.estimateCalls = 0;
});
afterEach(() => vi.restoreAllMocks());

/** The contents field's entries: the title, and what the page-number field shows ("" when blank or absent). */
function contentsEntries(xml: string): { title: string; page: string }[] {
  const sdt = xml.match(/<w:sdt>[\s\S]*?<\/w:sdt>/)?.[0] ?? "";
  return (sdt.match(/<w:p>[\s\S]*?<\/w:p>/g) ?? [])
    .filter((p) => /<w:pStyle w:val="TOC\d"\/>/.test(p))
    .map((p) => ({
      title: p.match(/<w:t[^>]*>([^<]+)<\/w:t>/)?.[1] ?? "",
      page: p.match(/PAGEREF[^<]*<\/w:instrText><w:fldChar w:fldCharType="separate"\/><w:t[^>]*>([^<]*)<\/w:t>/)?.[1] ?? "",
    }));
}

// The book fixture with plain page numbers: with "page X of Y" and native endnotes the bookmark for "of Y" sits in the
// last endnote and the layout is not used (WD-10, tested in docxLastPage.test.ts).
const book = () => {
  const p = bookFixture();
  p.documentSettings = { ...p.documentSettings!, pageNumberStyle: "n" };
  return p;
};

const TITLES = [
  "Synthetic front matter",
  "After the page break",
  "Body",
  "Synthetic body",
  "A second-level heading",
  "Bibliography",
  "Notes",
];

it("a layout that finishes gives the contents its numbers and a clean field", async () => {
  const parts = await wordParts(await exportDocx(book()));
  const entries = contentsEntries(parts.document);
  expect(entries.map((e) => e.title)).toEqual(TITLES);
  for (const e of entries) expect(e.page, e.title).toMatch(/^(\d+|[ivxlcm]+)$/);
  expect(parts.document).toContain('<w:fldChar w:fldCharType="begin"/><w:instrText xml:space="preserve">TOC ');
  expect(parts.document).not.toContain("w:dirty");
  expect(parts.settings).not.toContain("<w:updateFields");
  expect(layout.layoutCalls).toBeGreaterThan(0);
}, 30_000);

it("a layout that stops gives today's file: a dirty field and no numbers", async () => {
  const p = book();
  // A font that is not in the layout's width tables and is not embedded: the layout stops there.
  p.documentSettings = { ...p.documentSettings!, font: "Garamond" };
  const parts = await wordParts(await exportDocx(p));
  expect(parts.document).toContain('w:fldCharType="begin" w:dirty="true"');
  expect(parts.document).not.toContain("PAGEREF _Toc");
  const entries = contentsEntries(parts.document);
  expect(entries.map((e) => e.title)).toEqual(TITLES);
  expect(entries.every((e) => e.page === "")).toBe(true);
  expect(layout.layoutCalls).toBeGreaterThan(0);
}, 30_000);

it("a layout that finishes but leaves one entry blank gives today's file", async () => {
  layout.blankLast = true;
  const parts = await wordParts(await exportDocx(book()));
  expect(layout.estimateCalls).toBeGreaterThan(0);
  expect(parts.document).toContain('w:fldCharType="begin" w:dirty="true"');
  expect(parts.document).not.toContain("PAGEREF _Toc");
  expect(contentsEntries(parts.document).map((e) => e.title)).toEqual(TITLES);
}, 30_000);

it("with the contents off the layout code is never called", async () => {
  const p = book();
  p.documentSettings = { ...p.documentSettings!, toc: false };
  const parts = await wordParts(await exportDocx(p));
  expect(layout.layoutCalls).toBe(0);
  expect(layout.estimateCalls).toBe(0);
  expect(parts.document).not.toContain("TOC \\h");
});

function longProject(paragraphs: number) {
  const p = newProject("Long");
  const words = "alpha beta gamma delta epsilon zeta eta theta iota kappa ".repeat(10).trim(); // 100 words
  const content = [];
  for (let i = 0; i < paragraphs; i += 1) {
    if (i % 10 === 0) content.push({ type: "heading", attrs: { level: 1 }, content: [text(`Part ${i / 10}`)] });
    content.push(para(text(words)));
  }
  p.entries = [entry("section", "Long")];
  p.order = [p.entries[0].id];
  p.entries[0].content = { type: "doc", content };
  p.documentSettings = { ...defaultDocumentSettings, toc: true };
  return p;
}

it("a 5,000-word project gets its numbers", async () => {
  const started = Date.now();
  const parts = await wordParts(await exportDocx(longProject(50)));
  console.log(`WD-9 timing: 5,000 words, contents on: ${((Date.now() - started) / 1000).toFixed(1)} s`);
  const entries = contentsEntries(parts.document);
  expect(entries.length).toBeGreaterThanOrEqual(5);
  for (const e of entries) expect(e.page, e.title).not.toBe("");
}, 60_000);

it("a 100,000-word project exports with the contents in under 20 seconds (it keeps today's file)", async () => {
  const started = Date.now();
  const parts = await wordParts(await exportDocx(longProject(1000)));
  const seconds = (Date.now() - started) / 1000;
  console.log(`WD-9 timing: 100,000 words, contents on: ${seconds.toFixed(1)} s`);
  expect(layout.layoutCalls).toBe(0);
  expect(contentsEntries(parts.document).length).toBeGreaterThanOrEqual(100);
  expect(seconds).toBeLessThan(20);
}, 60_000);

it("a project of 20,000 words or more keeps today's file and never runs the layout", async () => {
  const parts = await wordParts(await exportDocx(longProject(200)));
  expect(layout.layoutCalls).toBe(0);
  expect(layout.estimateCalls).toBe(0);
  expect(parts.document).toContain('w:fldCharType="begin" w:dirty="true"');
  expect(contentsEntries(parts.document).every((e) => e.page === "")).toBe(true);
}, 60_000);
