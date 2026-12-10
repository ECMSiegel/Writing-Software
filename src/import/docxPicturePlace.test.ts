import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import type { JSONContent } from "@tiptap/react";
import { previewDocx } from "./docxImport";
import { r } from "./docxTestKit";

const PNG = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="),
  (c) => c.charCodeAt(0),
);
const OTHER = Uint8Array.from([...PNG, 0]);
const drawingRun = (rId: string, n: number) =>
  `<w:r><w:drawing><wp:inline><wp:extent cx="95250" cy="95250"/><wp:docPr id="${n}" name="Picture ${n}" descr="pic${n}"/>` +
  `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:embed="${rId}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;

async function build(body: string, numbering = "", styles = ""): Promise<ArrayBuffer> {
  const zip = new JSZip();
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  zip.file("[Content_Types].xml", `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.file("_rels/.rels", `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file("word/_rels/document.xml.rels", `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/a.png"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/b.png"/></Relationships>`);
  zip.file("word/media/a.png", PNG);
  zip.file("word/media/b.png", OTHER);
  if (numbering) zip.file("word/numbering.xml", `${head}<w:numbering xmlns:w="${W}">${numbering}</w:numbering>`);
  if (styles) zip.file("word/styles.xml", `${head}<w:styles xmlns:w="${W}">${styles}</w:styles>`);
  zip.file("word/document.xml", `${head}<w:document xmlns:w="${W}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}</w:body></w:document>`);
  return zip.generateAsync({ type: "arraybuffer" });
}
const blocksOf = async (body: string, extra: { numbering?: string; styles?: string } = {}) =>
  (await previewDocx(await build(body, extra.numbering, extra.styles), "t.docx")).project.entries[0].content.content ?? [];
const wordsOf = (nodes: JSONContent[]): string[] => {
  const out: string[] = [];
  const walk = (n: JSONContent) => {
    if (n.type === "text") out.push(...(n.text ?? "").split(/\s+/).filter(Boolean));
    (n.content ?? []).forEach(walk);
  };
  nodes.forEach(walk);
  return out;
};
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
});
