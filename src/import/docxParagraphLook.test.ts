import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { exportDocx } from "../export/docx";
import { importDocx, p, r } from "./docxTestKit";

const TAB = "<w:r><w:tab/></w:r>";
const para = (pPr: string, ...runs: string[]) => `<w:p><w:pPr>${pPr}</w:pPr>${runs.join("")}</w:p>`;
const style = (id: string, name: string, pPr = "", basedOn = "") =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>${basedOn ? `<w:basedOn w:val="${basedOn}"/>` : ""}${pPr ? `<w:pPr>${pPr}</w:pPr>` : ""}</w:style>`;

const blocksOf = async (parts: Parameters<typeof importDocx>[0]) => (await importDocx(parts)).project.entries[0].content.content ?? [];
const wordsOf = (nodes: JSONContent[]): string[] => {
  const out: string[] = [];
  const walk = (n: JSONContent) => {
    if (n.type === "text") out.push(...(n.text ?? "").split(/\s+/).filter(Boolean));
    (n.content ?? []).forEach(walk);
  };
  nodes.forEach(walk);
  return out;
};

describe("Word paragraph look (WD-19)", () => {
  it("(a) direct w:ind gives indentLeft and firstLineIndent in inches; a hanging indent is left out, the first line stays where Word draws it", async () => {
    const blocks = await blocksOf({
      body: para('<w:ind w:left="720" w:firstLine="360"/>', r("indented words")) + para('<w:ind w:left="720" w:hanging="360"/>', r("hung words")) + para('<w:ind w:right="1440"/>', r("right words")),
    });
    expect(blocks[0].attrs).toMatchObject({ indentLeft: "0.5in", firstLineIndent: "0.25in" });
    // Repair (review of T644): never a negative first line; the left indent less the hang (0.5in - 0.25in).
    expect(blocks[1].attrs).toMatchObject({ indentLeft: "0.25in" });
    expect(blocks[1].attrs?.firstLineIndent).toBeUndefined();
    expect(blocks[2].attrs).toMatchObject({ indentRight: "1in" });
    expect(wordsOf(blocks)).toEqual(["indented", "words", "hung", "words", "right", "words"]);
  });

  it("(a2) a w:ind first-line value replaces the WD-14 tab indent; with no w:ind the tab indent stays", async () => {
    const blocks = await blocksOf({
      body: para('<w:ind w:firstLine="360"/>', TAB, r("with indent")) + para("", TAB, TAB, r("tabs only")),
    });
    expect(blocks[0].attrs).toMatchObject({ firstLineIndent: "0.25in" });
    expect(blocks[1].attrs).toMatchObject({ firstLineIndent: "1in" });
    expect(wordsOf(blocks)).toEqual(["with", "indent", "tabs", "only"]);
  });

  it("(b) spacing before, after and line (auto) import; an exact line rule is left out", async () => {
    const blocks = await blocksOf({
      body: para('<w:spacing w:before="240" w:after="120" w:line="360" w:lineRule="auto"/>', r("spaced words")) + para('<w:spacing w:line="300" w:lineRule="exact"/>', r("exact words")),
    });
    expect(blocks[0].attrs).toMatchObject({ spaceBefore: "12pt", spaceAfter: "6pt", lineHeight: "1.5" });
    expect(blocks[1].attrs?.lineHeight).toBeUndefined();
    expect(wordsOf(blocks)).toEqual(["spaced", "words", "exact", "words"]);
  });

  it("(b2) a paragraph's own style gives the look, direct settings win", async () => {
    const styles = style("Body", "Body Text", '<w:ind w:firstLine="720"/><w:spacing w:after="200"/>');
    const blocks = await blocksOf({
      body: para('<w:pStyle w:val="Body"/>', r("from style")) + para('<w:pStyle w:val="Body"/><w:ind w:firstLine="0"/>', r("direct wins")),
      styles,
    });
    expect(blocks[0].attrs).toMatchObject({ firstLineIndent: "0.5in", spaceAfter: "10pt" });
    expect(blocks[1].attrs).toMatchObject({ firstLineIndent: "0", spaceAfter: "10pt" });
  });

  it("(c) Quote paragraphs become one blockquote with no extra indent; other text stays outside", async () => {
    const styles = style("Quote", "Quote", '<w:ind w:left="864" w:right="864"/>');
    const q = (t: string) => para('<w:pStyle w:val="Quote"/>', r(t));
    const blocks = await blocksOf({ body: p(r("before text")) + q("first quote") + q("second quote") + p(r("middle text")) + q("lone quote"), styles });
    expect(blocks.map((b) => b.type)).toEqual(["paragraph", "blockquote", "paragraph", "blockquote"]);
    expect(blocks[1].content).toHaveLength(2);
    expect(blocks[1].content![0].attrs?.indentLeft).toBeUndefined();
    expect(blocks[1].content![0].attrs?.indentRight).toBeUndefined();
    expect(wordsOf(blocks)).toEqual(["before", "text", "first", "quote", "second", "quote", "middle", "text", "lone", "quote"]);
  });

  it("(d) a plain file (Normal style, no direct settings, document defaults) gets no indent or spacing attributes", async () => {
    const styles =
      `<w:docDefaults><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
      style("Normal", "Normal", '<w:spacing w:after="160"/>');
    const blocks = await blocksOf({ body: para('<w:pStyle w:val="Normal"/>', r("plain one")) + p(r("plain two")), styles });
    for (const b of blocks) {
      expect(b.attrs?.indentLeft).toBeUndefined();
      expect(b.attrs?.indentRight).toBeUndefined();
      expect(b.attrs?.firstLineIndent).toBeUndefined();
      expect(b.attrs?.spaceBefore).toBeUndefined();
      expect(b.attrs?.spaceAfter).toBeUndefined();
      expect(b.attrs?.lineHeight).toBeUndefined();
    }
    expect(wordsOf(blocks)).toEqual(["plain", "one", "plain", "two"]);
  });

  it("(e) a heading imports no indent or spacing; list items keep none either", async () => {
    const styles = style("Heading1", "heading 1", '<w:spacing w:before="480"/><w:outlineLvl w:val="0"/>');
    const numbering = '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>';
    const item = para('<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:ind w:left="720" w:hanging="360"/>', r("an item"));
    const blocks = await blocksOf({ body: para('<w:pStyle w:val="Heading1"/><w:ind w:left="720"/><w:spacing w:after="240"/>', r("Big head")) + item, styles, numbering });
    expect(blocks[0].type).toBe("heading");
    expect(JSON.stringify(blocks[0].attrs)).not.toMatch(/indent|space|lineHeight/i);
    expect(JSON.stringify(blocks[1])).not.toMatch(/indentLeft|firstLineIndent|spaceAfter/);
    expect(wordsOf(blocks)).toEqual(["Big", "head", "an", "item"]);
  });

  it("(f) keepNext and the like are ignored", async () => {
    const blocks = await blocksOf({ body: para("<w:keepNext/><w:keepLines/><w:widowControl/>", r("kept words")) });
    expect(blocks[0].attrs ?? {}).toEqual({});
    expect(wordsOf(blocks)).toEqual(["kept", "words"]);
  });

  it("(g) a hanging indent, direct or from a style, imports with no negative first line and the project exports to Word", async () => {
    const styles = style("Bibliography", "Bibliography", '<w:ind w:left="720" w:hanging="720"/>');
    const draft = await importDocx({
      body:
        para('<w:ind w:left="720" w:hanging="720"/>', r("direct hang")) +
        para('<w:pStyle w:val="Bibliography"/>', r("style hang")) +
        para('<w:pStyle w:val="Bibliography"/><w:ind w:left="1440"/>', r("left wins")),
      styles,
    });
    const blocks = draft.project.entries[0].content.content ?? [];
    for (const b of blocks) expect(String(b.attrs?.firstLineIndent ?? "")).not.toMatch(/^-/);
    expect(blocks[0].attrs).toMatchObject({ indentLeft: "0" });
    expect(blocks[1].attrs).toMatchObject({ indentLeft: "0" });
    expect(blocks[2].attrs).toMatchObject({ indentLeft: "0.5in" });
    expect(wordsOf(blocks)).toEqual(["direct", "hang", "style", "hang", "left", "wins"]);
    const blob = await exportDocx(draft.project);
    expect(blob.size).toBeGreaterThan(0);
  });

  it("(h) a Quote paragraph that is not wrapped (it holds a picture or a page break) keeps its style's side indents", async () => {
    const styles = style("Quote", "Quote", '<w:ind w:left="864" w:right="864"/>');
    const PNG_1x1 = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
    const picture =
      '<w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="95250" cy="95250"/><wp:docPr id="1" name="Picture 1"/>' +
      '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:blipFill>' +
      '<a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="rId9"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
    const blocks = await blocksOf({
      body:
        para('<w:pStyle w:val="Quote"/>', r("pictured quote"), picture) +
        para('<w:pStyle w:val="Quote"/>', r("quoted before"), '<w:r><w:br w:type="page"/></w:r>', r("quoted after")) +
        para('<w:pStyle w:val="Quote"/>', r("wrapped quote")),
      styles,
      rels: '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>',
      extra: { "word/media/image1.png": PNG_1x1 },
    });
    expect(blocks.map((b) => b.type)).toEqual(["paragraph", "image", "paragraph", "pageBreak", "paragraph", "blockquote"]);
    for (const i of [0, 2, 4]) expect(blocks[i].attrs).toMatchObject({ indentLeft: "0.6in", indentRight: "0.6in" });
    expect(blocks[5].content![0].attrs?.indentLeft).toBeUndefined();
    expect(wordsOf(blocks)).toEqual(["pictured", "quote", "quoted", "before", "quoted", "after", "wrapped", "quote"]);
  });
});
