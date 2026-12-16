import { expect, it } from "vitest";
import JSZip from "jszip";
import { exportDocx } from "./docx";
import { bookFixture } from "./wordFixtures";
import { wordParts } from "./wordParts";

// WD-10, superseded by FX-9 (ledger FX-d): "page X of Y" with native endnotes at the end. No bookmark place works
// there (one in the last endnote gave "page 3 of 1"), so the footer asks Word for a count instead: SECTIONPAGES, the
// body section's own pages, when the body starts after roman front pages; "= NUMPAGES - 1", the document's pages less
// the unnumbered title page, when only that title page comes first. Without native endnotes the body bookmark stays.
const named = (xml: string) => xml.match(/<w:bookmarkStart[^>]*w:name="pw_last"/g)?.length ?? 0;

async function footers(blob: Blob): Promise<string> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const names = Object.keys(zip.files).filter((n) => /^word\/footer\d*\.xml$/.test(n));
  return (await Promise.all(names.map((n) => zip.file(n)!.async("string")))).join("");
}

// Every field instruction in a part, in order, spaces trimmed.
const instructions = (xml: string) => [...xml.matchAll(/<w:instrText[^>]*>([^<]*)<\/w:instrText>/g)].map((m) => m[1].trim());

it("FX-9 (a): roman front pages and endnotes: the footer's \"of Y\" is SECTIONPAGES, with no PAGEREF and no pw_last bookmark anywhere", async () => {
  const blob = await exportDocx(bookFixture());
  const { document, endnotes } = await wordParts(blob);
  const footer = await footers(blob);
  expect(footer).not.toContain("PAGEREF");
  expect(instructions(footer)).toContain("SECTIONPAGES");
  expect(named(document) + named(endnotes) + named(footer)).toBe(0);
}, 30_000);

it("FX-9 (b): a Chicago title page, no front matter, endnotes: the footer's \"of Y\" is a dirty \"= NUMPAGES - 1\" field, with no PAGEREF and no pw_last bookmark anywhere", async () => {
  const p = bookFixture();
  p.documentSettings = { ...p.documentSettings!, frontMatterEnd: undefined };
  const blob = await exportDocx(p);
  const { document, endnotes } = await wordParts(blob);
  const footer = await footers(blob);
  expect(footer).not.toContain("PAGEREF");
  expect(footer).not.toContain("SECTIONPAGES");
  // The outer formula field, dirty so Word works it out on opening, holding the NUMPAGES field inside its code.
  expect(footer).toMatch(
    /<w:fldChar w:fldCharType="begin" w:dirty="true"\/><w:instrText xml:space="preserve">= <\/w:instrText><w:fldChar w:fldCharType="begin"\/><w:instrText xml:space="preserve">NUMPAGES<\/w:instrText><w:fldChar w:fldCharType="separate"\/><w:fldChar w:fldCharType="end"\/><w:instrText xml:space="preserve"> - 1<\/w:instrText><w:fldChar w:fldCharType="separate"\/><w:fldChar w:fldCharType="end"\/>/,
  );
  expect(named(document) + named(endnotes) + named(footer)).toBe(0);
}, 30_000);

it("footnotes: the one-point line in the body keeps the bookmark and the endnotes part has none", async () => {
  const p = bookFixture();
  p.documentSettings = { ...p.documentSettings!, notes: "foot", toc: false };
  const { document, endnotes } = await wordParts(await exportDocx(p));
  expect(named(document)).toBe(1);
  expect(named(endnotes)).toBe(0);
});

it("endnote placement without any note keeps the body bookmark", async () => {
  const p = bookFixture();
  p.research = { ...p.research!, footnotes: [] };
  p.entries.forEach((e) => (e.content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "No notes here." }] }] }));
  p.documentSettings = { ...p.documentSettings!, toc: false };
  const { document, endnotes } = await wordParts(await exportDocx(p));
  expect(named(document)).toBe(1);
  expect(named(endnotes)).toBe(0);
});

// The layout code (WD-9) reads the body only, so with endnotes at the end the file is still written without page
// numbers (dirty fields): Word fills the contents itself, and the footer's count is Word's own field.
const result = (footer: string) =>
  footer.match(/PAGEREF pw_last<\/w:instrText><w:fldChar w:fldCharType="separate"\/>(?:<w:t[^>]*>([^<]*)<\/w:t>)?<w:fldChar/);

it("endnotes, contents on: the contents is left for Word (dirty) and the footer asks Word for SECTIONPAGES, never a bookmark", async () => {
  const blob = await exportDocx(bookFixture());
  const footer = await footers(blob);
  expect(result(footer)).toBeNull();
  expect(footer).toContain('<w:instrText xml:space="preserve">SECTIONPAGES</w:instrText>');
  const { document } = await wordParts(blob);
  expect(document).toContain('w:fldCharType="begin" w:dirty="true"/><w:instrText xml:space="preserve">TOC ');
}, 30_000);

it("bookmark in the body, contents on, layout finishing: the footer's last-page result is a number, never nothing", async () => {
  const p = bookFixture();
  p.documentSettings = { ...p.documentSettings!, notes: "foot" };
  const footer = await footers(await exportDocx(p));
  expect(result(footer), footer).not.toBeNull();
  expect(result(footer)![1] ?? "").toMatch(/^\d+$/);
}, 30_000);
