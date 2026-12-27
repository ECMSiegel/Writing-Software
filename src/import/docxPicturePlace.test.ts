import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { previewDocx } from "./docxImport";
import { docxFile, PNG_1x1, r, wordsOf } from "./docxTestKit";

const OTHER = Uint8Array.from([...PNG_1x1, 0]);
const drawingRun = (rId: string, n: number) =>
  `<w:r><w:drawing><wp:inline><wp:extent cx="95250" cy="95250"/><wp:docPr id="${n}" name="Picture ${n}" descr="pic${n}"/>` +
  `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:embed="${rId}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;

function build(body: string, numbering?: string, styles?: string, footnotes?: string): Promise<ArrayBuffer> {
  const picture = (id: string, file: string) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${file}"/>`;
  const extra = { "word/media/a.png": PNG_1x1, "word/media/b.png": OTHER };
  return docxFile({ body, numbering, styles, footnotes, rels: picture("rId2", "a.png") + picture("rId3", "b.png"), extra });
}
const blocksOf = async (body: string, extra: { numbering?: string; styles?: string } = {}) =>
  (await previewDocx(await build(body, extra.numbering, extra.styles), "t.docx")).project.entries[0].content.content ?? [];
const types = (nodes: JSONContent[]) => nodes.map((n) => n.type);
const alts = (nodes: JSONContent[]) => nodes.filter((n) => n.type === "image").map((n) => n.attrs?.alt);

describe("Pictures keep their place in the paragraph (WD-21)", () => {
  it("(a) text, picture, text imports as paragraph, image, paragraph in that order", async () => {
    const blocks = await blocksOf(`<w:p>${r("before it")}${drawingRun("rId2", 1)}${r("after it")}</w:p>`);
    expect(types(blocks)).toEqual(["paragraph", "image", "paragraph"]);
    expect(wordsOf([blocks[0]])).toEqual(["before", "it"]);
    expect(wordsOf([blocks[2]])).toEqual(["after", "it"]);
    expect(wordsOf(blocks)).toEqual(["before", "it", "after", "it"]);
  });

  it("(b) a paragraph that is only a picture is the image alone; a picture at either end leaves no empty paragraph", async () => {
    const only = await blocksOf(`<w:p>${drawingRun("rId2", 1)}</w:p>`);
    expect(types(only)).toEqual(["image"]);
    const ends = await blocksOf(`<w:p>${drawingRun("rId2", 1)}${r("tail words")}</w:p><w:p>${r("head words")}${drawingRun("rId3", 2)}</w:p>`);
    expect(types(ends)).toEqual(["image", "paragraph", "paragraph", "image"]);
    expect(wordsOf(ends)).toEqual(["tail", "words", "head", "words"]);
  });

  it("(c) two pictures in one paragraph keep their order around the text", async () => {
    const blocks = await blocksOf(`<w:p>${r("one")}${drawingRun("rId2", 1)}${r("two")}${drawingRun("rId3", 2)}${r("three")}</w:p>`);
    expect(types(blocks)).toEqual(["paragraph", "image", "paragraph", "image", "paragraph"]);
    expect(alts(blocks)).toEqual(["pic1", "pic2"]);
    expect(wordsOf(blocks)).toEqual(["one", "two", "three"]);
    const touching = await blocksOf(`<w:p>${drawingRun("rId2", 1)}${drawingRun("rId3", 2)}</w:p>`);
    expect(types(touching)).toEqual(["image", "image"]);
    expect(alts(touching)).toEqual(["pic1", "pic2"]);
  });

  it("(d) in a list item or a table cell the picture still follows the paragraph", async () => {
    const numbering = '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>';
    const item = `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>${r("item before")}${drawingRun("rId2", 1)}${r("item after")}</w:p>`;
    const cell = `<w:tbl><w:tr><w:tc><w:p>${r("cell before")}${drawingRun("rId3", 2)}${r("cell after")}</w:p></w:tc></w:tr></w:tbl>`;
    const blocks = await blocksOf(item + cell, { numbering });
    // Today a list item holding a picture comes out as a plain paragraph followed by the picture; that is kept.
    expect(types(blocks)).toEqual(["paragraph", "image", "table"]);
    expect(wordsOf([blocks[0]])).toEqual(["item", "before", "item", "after"]);
    const cellBlocks = blocks[2].content![0].content![0].content!;
    expect(types(cellBlocks)).toEqual(["paragraph", "image"]);
    expect(wordsOf(blocks)).toEqual(["item", "before", "item", "after", "cell", "before", "cell", "after"]);
  });

  it("(e) a Word Caption paragraph after a picture still becomes its caption", async () => {
    const styles = '<w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="caption"/></w:style>';
    const blocks = await blocksOf(`<w:p>${r("lead in")}${drawingRun("rId2", 1)}</w:p><w:p><w:pPr><w:pStyle w:val="Caption"/></w:pPr>${r("Figure one")}</w:p>`, { styles });
    expect(types(blocks)).toEqual(["paragraph", "image"]);
    expect(blocks[1].attrs?.caption).toBe("Figure one");
  });

  it("(f) a heading split by a picture keeps its level on both halves; a page break still splits too", async () => {
    const styles = '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style>';
    const heading = await blocksOf(`<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>${r("Top")}${drawingRun("rId2", 1)}${r("Bottom")}</w:p>`, { styles });
    expect(types(heading)).toEqual(["heading", "image", "heading"]);
    expect(heading.map((b) => b.attrs?.level)).toEqual([1, undefined, 1]);
    const PB = '<w:r><w:br w:type="page"/></w:r>';
    const mixed = await blocksOf(`<w:p>${r("aa")}${drawingRun("rId2", 1)}${r("bb")}${PB}${r("cc")}</w:p>`);
    expect(types(mixed)).toEqual(["paragraph", "image", "paragraph", "pageBreak", "paragraph"]);
    expect(wordsOf(mixed)).toEqual(["aa", "bb", "cc"]);
  });

  it("(g) words and pictures written in one run keep their order", async () => {
    const drawing = (rId: string, n: number) => drawingRun(rId, n).slice("<w:r>".length, -"</w:r>".length);
    const t = (s: string) => `<w:t>${s}</w:t>`;
    const blocks = await blocksOf(`<w:p><w:r>${t("Before")}${drawing("rId2", 1)}${t("Between")}${drawing("rId3", 2)}${t("After")}</w:r></w:p>`);
    expect(types(blocks)).toEqual(["paragraph", "image", "paragraph", "image", "paragraph"]);
    expect(alts(blocks)).toEqual(["pic1", "pic2"]);
    expect(wordsOf(blocks)).toEqual(["Before", "Between", "After"]);
  });
});

describe("A picture's caption loses nothing (final review 2, F4 and F7)", () => {
  const styles = '<w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="caption"/></w:style>';
  const picture = `<w:p>${drawingRun("rId2", 1)}</w:p>`;
  const caption = (inside: string) => `<w:p><w:pPr><w:pStyle w:val="Caption"/></w:pPr>${inside}</w:p>`;
  const NOTE = '<w:r><w:footnoteReference w:id="1"/></w:r>';
  const read = async (body: string) =>
    (await previewDocx(await build(body, undefined, styles, `<w:footnote w:id="1"><w:p>${r("Courtesy of East Gallery")}</w:p></w:footnote>`), "t.docx")).project;

  it("a second caption paragraph stays in the text; the first one is the caption", async () => {
    const blocks = (await read(picture + caption(r("Figure 1. The road")) + caption(r("Source: John Smith")))).entries[0].content.content!;
    expect(types(blocks)).toEqual(["image", "paragraph"]);
    expect(blocks[0].attrs?.caption).toBe("Figure 1. The road");
    expect(blocks[1].attrs?.paragraphStyle).toBe("caption");
    expect(wordsOf([blocks[1]])).toEqual(["Source:", "John", "Smith"]);
  });

  it("a caption Word wrote in several runs, its number a field, is one line", async () => {
    const number = `<w:fldSimple w:instr=" SEQ Figure ">${r("1")}</w:fldSimple>`;
    const blocks = (await read(picture + caption(r("Figure ") + number + r(". The ") + r("road", "<w:i/>")))).entries[0].content.content!;
    expect(types(blocks)).toEqual(["image"]);
    expect(blocks[0].attrs?.caption).toBe("Figure 1. The road");
  });

  it("a caption with a footnote stays a paragraph, its note in place", async () => {
    const project = await read(picture + caption(r("Figure 1.") + NOTE));
    const blocks = project.entries[0].content.content!;
    expect(types(blocks)).toEqual(["image", "paragraph"]);
    expect(blocks[0].attrs?.caption).toBeUndefined();
    expect(blocks[1].content!.map((n) => n.type)).toEqual(["text", "footnoteReference"]);
    expect(blocks[1].content![1].attrs?.id).toBe(project.research!.footnotes[0].id);
  });

  it("a caption with a link stays a paragraph, its address with it", async () => {
    const link = '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> HYPERLINK "https://example.com/" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>';
    const blocks = (await read(picture + caption(r("Source: ") + link + r("the archive") + '<w:r><w:fldChar w:fldCharType="end"/></w:r>'))).entries[0].content.content!;
    expect(types(blocks)).toEqual(["image", "paragraph"]);
    expect(blocks[1].content![1].marks).toContainEqual({ type: "link", attrs: { href: "https://example.com/" } });
  });
});
