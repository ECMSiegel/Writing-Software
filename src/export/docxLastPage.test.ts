import { expect, it } from "vitest";
import JSZip from "jszip";
import { exportDocx } from "./docx";
import { bookFixture } from "./wordFixtures";
import { wordParts } from "./wordParts";

// WD-10: "page X of Y" asks Word for the page of the bookmark pw_last. With native endnotes the document's last page is
// the last page of the endnotes, so the bookmark goes into the last endnote's last paragraph, not onto a one-point line
// after the body. Without native endnotes it stays where it was.
const named = (xml: string) => xml.match(/<w:bookmarkStart[^>]*w:name="pw_last"/g)?.length ?? 0;

async function footers(blob: Blob): Promise<string> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const names = Object.keys(zip.files).filter((n) => /^word\/footer\d*\.xml$/.test(n));
  return (await Promise.all(names.map((n) => zip.file(n)!.async("string")))).join("");
}

it("native endnotes: the bookmark sits once, in the last endnote; the body has none; the footer still asks for it", async () => {
  const blob = await exportDocx(bookFixture());
  const { document, endnotes } = await wordParts(blob);
  expect(named(endnotes)).toBe(1);
  expect(named(document)).toBe(0);
  expect(await footers(blob)).toContain("PAGEREF pw_last");
  // In the last paragraph of the last endnote, after its text.
  const last = [...endnotes.matchAll(/<w:endnote [^>]*>[\s\S]*?<\/w:endnote>/g)].at(-1)![0];
  const paragraphs = last.match(/<w:p>[\s\S]*?<\/w:p>/g)!;
  expect(paragraphs.at(-1)).toContain('w:name="pw_last"');
  expect(paragraphs.at(-1)).toContain("A synthetic endnote.");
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

// The layout code (WD-9) reads the body only: for a bookmark in an endnote it writes the page of the note's reference,
// which is wrong, and Word would not ask to update it. So with the bookmark in an endnote the file is written without
// page numbers (dirty fields) and Word fills the footer's "of Y" and the contents itself.
const result = (footer: string) =>
  footer.match(/PAGEREF pw_last<\/w:instrText><w:fldChar w:fldCharType="separate"\/>(?:<w:t[^>]*>([^<]*)<\/w:t>)?<w:fldChar/);

it("bookmark in an endnote, contents on: the footer's last-page result is left for Word (dirty, empty), never a wrong number", async () => {
  const blob = await exportDocx(bookFixture());
  const footer = await footers(blob);
  expect(result(footer), footer).not.toBeNull();
  expect(result(footer)![1] ?? "").toBe("");
  expect(footer).toContain('w:fldCharType="begin" w:dirty="true"/><w:instrText xml:space="preserve">PAGEREF pw_last');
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
