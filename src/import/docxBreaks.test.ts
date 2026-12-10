import { describe, expect, it } from "vitest";
import { importDocx, p, r } from "./docxTestKit";

const PB = '<w:r><w:br w:type="page"/></w:r>';
const MC = "http://schemas.openxmlformats.org/markup-compatibility/2006";
const WPS = "http://schemas.microsoft.com/office/word/2010/wordprocessingShape";
const VML = "urn:schemas-microsoft-com:vml";
const TRACKED = "Document contains tracked changes; revisions were imported in their accepted state.";
const TEXTBOX = "Text boxes were left out; their text was not imported.";

const importBody = async (body: string) => {
  const d = await importDocx({ body });
  return { blocks: d.project.entries[0].content.content ?? [], warnings: d.warnings };
};
const textIn = (n: any): string =>
  n?.type === "text" ? n.text : n?.type === "hardBreak" ? "\n" : (n?.content ?? []).map(textIn).join(" ");
const words = (blocks: any[]) =>
  blocks.flatMap((b) => textIn(b).split(/\s+/).filter(Boolean));
const shape = (blocks: any[]) => blocks.map((b) => b.type);

describe("page breaks inside a paragraph (WD-15)", () => {
  it("(a) a break in the middle splits the paragraph and every word arrives", async () => {
    const { blocks } = await importBody(p(r("alpha beta "), PB, r("gamma delta")));
    expect(shape(blocks)).toEqual(["paragraph", "pageBreak", "paragraph"]);
    expect(words(blocks)).toEqual(["alpha", "beta", "gamma", "delta"]);
    expect(JSON.stringify(blocks)).not.toContain("hardBreak");
  });

  it("(a2) a break at the very start or end leaves no empty paragraph", async () => {
    const { blocks } = await importBody(
      p(PB, r("starts")) + p(r("ends"), PB) + p(PB) + p(r("a"), PB, PB, r("b")),
    );
    expect(shape(blocks)).toEqual([
      "pageBreak", "paragraph", // starts
      "paragraph", "pageBreak", // ends
      "pageBreak", // only a break
      "paragraph", "pageBreak", "pageBreak", "paragraph", // a, b
    ]);
    expect(words(blocks)).toEqual(["starts", "ends", "a", "b"]);
  });

  it("(a3) each part keeps the paragraph's type, level, alignment and marks", async () => {
    const heading = `<w:p><w:pPr><w:pStyle w:val="Heading2"/><w:jc w:val="center"/></w:pPr>${r("Top", "<w:b/>")}${PB}${r("Bottom")}</w:p>`;
    const { blocks } = await importBody(heading);
    expect(shape(blocks)).toEqual(["heading", "pageBreak", "heading"]);
    expect(blocks[0].attrs).toMatchObject({ level: 2, textAlign: "center" });
    expect(blocks[2].attrs).toMatchObject({ level: 2, textAlign: "center" });
    expect(words(blocks)).toEqual(["Top", "Bottom"]);
  });

  it("(a4) a heading that is only a break leaves no empty heading", async () => {
    const { blocks } = await importBody(`<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>${PB}</w:p>` + p(r("next")));
    expect(shape(blocks)).toEqual(["pageBreak", "paragraph"]);
  });

  it("(a5) a line break and a column break stay hard breaks", async () => {
    const { blocks } = await importBody(
      p(r("one"), '<w:r><w:br/></w:r>', r("two"), '<w:r><w:br w:type="column"/></w:r>', r("three")),
    );
    expect(shape(blocks)).toEqual(["paragraph"]);
    expect(blocks[0].content?.filter((n) => n.type === "hardBreak")).toHaveLength(2);
    expect(words(blocks)).toEqual(["one", "two", "three"]);
  });

  it("(a6) in a list item or a table cell the break stays a hard break", async () => {
    const numbering =
      '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>';
    const li = `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>${r("item one")}${PB}${r("item two")}</w:p>`;
    const cell = `<w:tbl><w:tr><w:tc>${p(r("cell one"), PB, r("cell two"))}</w:tc></w:tr></w:tbl>`;
    const d = await importDocx({ body: li + cell, numbering });
    const blocks = d.project.entries[0].content.content ?? [];
    expect(shape(blocks)).toEqual(["bulletList", "table"]);
    expect(JSON.stringify(blocks)).not.toContain("pageBreak");
    expect(JSON.stringify(blocks).match(/hardBreak/g)).toHaveLength(2);
    expect(words(blocks)).toEqual(["item", "one", "item", "two", "cell", "one", "cell", "two"]);
  });

  it("(a7) a break with pageBreakBefore on the paragraph still gives words in order", async () => {
    const para = `<w:p><w:pPr><w:pageBreakBefore/></w:pPr>${r("x1")}${PB}${r("x2")}</w:p>`;
    const { blocks } = await importBody(para);
    expect(shape(blocks)).toEqual(["pageBreak", "paragraph", "pageBreak", "paragraph"]);
    expect(words(blocks)).toEqual(["x1", "x2"]);
  });
});

const wps = (inner: string) =>
  `<w:r><mc:AlternateContent xmlns:mc="${MC}"><mc:Choice Requires="wps"><w:drawing><wps:wsp xmlns:wps="${WPS}"><wps:txbx><w:txbxContent>${inner}</w:txbxContent></wps:txbx></wps:wsp></w:drawing></mc:Choice></mc:AlternateContent></w:r>`;
const vml = (inner: string) =>
  `<w:r><w:pict><v:shape xmlns:v="${VML}"><v:textbox><w:txbxContent>${inner}</w:txbxContent></v:textbox></v:shape></w:pict></w:r>`;
const bareBox = (inner: string) =>
  `<w:r><w:drawing><wps:wsp xmlns:wps="${WPS}"><wps:txbx><w:txbxContent>${inner}</w:txbxContent></wps:txbx></wps:wsp></w:drawing></w:r>`;

describe("text boxes are left out with a warning (WD-15)", () => {
  it("(b) all three shapes: the surrounding words stay, the box text does not, one warning", async () => {
    const { blocks, warnings } = await importBody(
      p(r("before "), wps(p(r("hidden one"))), r(" middle "), vml(p(r("hidden two"))), r(" and "), bareBox(p(r("hidden three"))), r(" after")),
    );
    expect(words(blocks)).toEqual(["before", "middle", "and", "after"]);
    expect(JSON.stringify(blocks)).not.toContain("hidden");
    expect(warnings.filter((w) => w === TEXTBOX)).toHaveLength(1);
  });

  it("(b2) no text box, no warning", async () => {
    const { warnings } = await importBody(p(r("plain")));
    expect(warnings).not.toContain(TEXTBOX);
  });

  it("(b3) a text box inside a table cell is also reported", async () => {
    const { blocks, warnings } = await importBody(`<w:tbl><w:tr><w:tc>${p(r("cell "), vml(p(r("secret"))))}</w:tc></w:tr></w:tbl>`);
    expect(words(blocks)).toEqual(["cell"]);
    expect(warnings).toContain(TEXTBOX);
  });
});

describe("moved text (WD-15)", () => {
  it("(c) moveTo text arrives, moveFrom text does not, and the tracked-changes warning shows", async () => {
    const { blocks, warnings } = await importBody(
      p(r("keep "), `<w:moveFrom w:id="1" w:author="a">${r("gone ")}</w:moveFrom>`, `<w:moveTo w:id="2" w:author="a">${r("moved ")}</w:moveTo>`, r("end")),
    );
    expect(words(blocks)).toEqual(["keep", "moved", "end"]);
    expect(warnings).toContain(TRACKED);
  });

  it("(c2) a moveTo wrapper at body level next to ins keeps its paragraphs; moveFrom drops them", async () => {
    const { blocks, warnings } = await importBody(
      `<w:moveFrom w:id="1" w:author="a">${p(r("old place"))}</w:moveFrom>` +
        `<w:moveTo w:id="2" w:author="a">${p(r("new place"))}</w:moveTo>` +
        `<w:ins w:id="3" w:author="a">${p(r("inserted"))}</w:ins>` +
        p(r("plain")),
    );
    expect(words(blocks)).toEqual(["new", "place", "inserted", "plain"]);
    expect(warnings).toContain(TRACKED);
  });

  it("(c3) moveTo inside a hyperlink-free run list keeps marks on the text", async () => {
    const { blocks } = await importBody(p(`<w:moveTo w:id="2" w:author="a">${r("bold", "<w:b/>")}</w:moveTo>`));
    expect(blocks[0].content?.[0].marks).toEqual([{ type: "bold" }]);
  });
});
