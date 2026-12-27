import { expect, it } from "vitest";
import "../import/docxTestKit";
import { previewWriting } from "../import/docxImport";
import { parseManuscript } from "../import/manuscript";
import { exportDocx } from "./docx";
import { bookFixture } from "./wordFixtures";
import { wordParts } from "./wordParts";
import { defaultDocumentSettings } from "../research/types";

const book = (hyphenate: boolean, title?: string) => {
  const p = bookFixture();
  if (title) p.title = title;
  p.documentSettings = { ...(p.documentSettings ?? defaultDocumentSettings), hyphenate };
  return p;
};

it("file properties: the title is the project title; no creator or last-modified-by name", async () => {
  const { core } = await wordParts(await exportDocx(book(false, "Fish & Chips <draft>")));
  expect(core).toContain("<dc:title>Fish &amp; Chips &lt;draft&gt;</dc:title>");
  expect(core).not.toContain("Un-named");
  expect(core).toMatch(/<dc:creator\s*\/>|<dc:creator><\/dc:creator>|^(?![\s\S]*<dc:creator>)/);
  expect(core).toMatch(/<cp:lastModifiedBy\s*\/>|<cp:lastModifiedBy><\/cp:lastModifiedBy>|^(?![\s\S]*<cp:lastModifiedBy>)/);
}, 30_000); // WD-9: a book with a contents also runs the page-number layout, which takes a few seconds when the Mac is busy

it("hyphenation names its language in the document defaults, and only when it is on", async () => {
  const on = await wordParts(await exportDocx(book(true)));
  const off = await wordParts(await exportDocx(book(false)));
  expect(on.styles).toMatch(/<w:docDefaults>[\s\S]*<w:lang w:val="en-US"[\s\S]*<\/w:docDefaults>/);
  expect(off.styles).not.toContain('<w:lang w:val="en-US"');
}, 30_000);

// 1,500 like lines: their part of the file packs tighter than an import takes.
it.each([["plain", ""], ["with contents", "# Start\n\n"]])("a very repetitive draft's file is one the app opens again (%s)", async (_, heading) => {
  const project = parseManuscript(heading + "Draft.\n\n".repeat(1500), "x.md");
  project.documentSettings = { ...project.documentSettings, toc: heading !== "" };
  const file = await exportDocx(project, new Map(), { resolve: async () => null });
  const back = await previewWriting(await file.arrayBuffer(), "x.docx");
  expect(back.project.entries[0].text.split("Draft.")).toHaveLength(1501);
});
