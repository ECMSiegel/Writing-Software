// The words a Word file shows come in, and what cannot is said.
import { describe, expect, it } from "vitest";
import { W, importDocx, p, r } from "./docxTestKit";
import { previewDocx } from "./docxImport";
import { exportDocx } from "../export/docx";
import { newProject } from "../model";
import type { ImportDraft } from "./importLimits";

const MC = 'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
const M = 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"';
/** As Word wraps what only newer versions draw: the new branch, and the fallback every reader takes. */
const either = (choice: string, fallback: string) =>
  `<mc:AlternateContent ${MC}><mc:Choice Requires="w14">${choice}</mc:Choice><mc:Fallback>${fallback}</mc:Fallback></mc:AlternateContent>`;
const equation = `<m:oMath ${M}><m:r><m:t>x2</m:t></m:r></m:oMath>`;
const drawing = (inside: string) => `<w:r><w:drawing><wp:inline xmlns:wp="wp">${inside}</wp:inline></w:drawing></w:r>`;

const ref = (kind: "footnote" | "endnote", id = 1) => `<w:r><w:${kind}Reference w:id="${id}"/></w:r>`;
const noteXml = (kind: "footnote" | "endnote", inside: string, id = 1) => `<w:${kind} w:id="${id}">${inside}</w:${kind}>`;
/** A file whose one footnote holds `inside`. */
const footnoted = (inside: string) => importDocx({ body: p(r("x"), ref("footnote")), footnotes: noteXml("footnote", inside) });

const notes = (draft: ImportDraft) => draft.project.research!.footnotes.map((note) => note.text);
const written = (draft: ImportDraft) => draft.project.entries[0].text;
const said = (draft: ImportDraft, what: RegExp) => draft.warnings.filter((w) => what.test(w)).length;
const UNSUPPORTED = /equations or shapes/;

describe("a footnote or endnote says what Word shows in it", () => {
  const shown =
    `<w:r><w:t>New</w:t><w:br/><w:t>York</w:t><w:tab/><w:t>and</w:t><w:cr/><w:t>well</w:t><w:noBreakHyphen/><w:t>known</w:t></w:r>` +
    `<w:moveTo>${r(" moved")}</w:moveTo>` +
    `<w:r>${either('<w16se:symEx xmlns:w16se="s"/>', '<w:t xml:space="preserve"> 🙂</w:t>')}</w:r>`;

  it.each(["footnote"] as const)("%s: moved words, line breaks, tabs, hyphens and fallback text", async (kind) => {
    const draft = await importDocx({ body: p(r("x"), ref(kind)), [`${kind}s`]: noteXml(kind, p(shown)) });
    expect(notes(draft)).toEqual(["New\nYork and\nwell-known moved 🙂"]);
  });

  it("words deleted or moved away stay out", async () => {
    const gone = `<w:moveFrom>${r("moved ")}</w:moveFrom><w:del><w:r><w:delText>gone </w:delText><w:t>gone </w:t></w:r></w:del>`;
    expect(notes(await footnoted(p(gone, r("Kept"), `<w:ins>${r(" added")}</w:ins>`)))).toEqual(["Kept added"]);
  });

  it("a table in a note comes in, a paragraph to a cell", async () => {
    const table = `<w:tbl><w:tr><w:tc>${p(r("Year"))}</w:tc><w:tc>${p(r("1848"))}</w:tc></w:tr></w:tbl>`;
    const draft = await footnoted(p(r("Figures:")) + table);
    expect(notes(draft)).toEqual(["Figures:\n\nYear\n\n1848"]);
    expect(written(draft)).not.toContain("[1]");
  });

  it("an equation in a note is left out and said, not turned into loose letters", async () => {
    const draft = await footnoted(p(r("Where "), equation, r(" holds.")));
    expect(notes(draft)).toEqual(["Where  holds."]);
    expect(said(draft, UNSUPPORTED)).toBe(1);
  });

  it("a symbol in a note is said, as one in the text is", async () => {
    const draft = await footnoted(p(r("Ticked "), '<w:r><w:sym w:font="Wingdings" w:char="F0FC"/></w:r>'));
    expect(notes(draft)).toEqual(["Ticked"]);
    expect(said(draft, /symbol/)).toBe(1);
  });

  it("a comment's content control still showing Word's prompt is not writing", async () => {
    const prompt = `<w:sdt><w:sdtPr><w:showingPlcHdr/></w:sdtPr><w:sdtContent>${r("Click or tap here to enter text.")}</w:sdtContent></w:sdt>`;
    const draft = await importDocx({
      body: p('<w:commentRangeStart w:id="0"/>', r("x"), '<w:commentRangeEnd w:id="0"/>'),
      extra: { "word/comments.xml": `<w:comments xmlns:w="${W}"><w:comment w:id="0">${p(r("Fill in"), prompt)}</w:comment></w:comments>` },
    });
    expect(draft.project.annotations![0].text).toBe("Fill in");
  });
});

describe("bold in a Word heading is what stands out in Word", () => {
  const style = (id: string, name: string, rPr: string, type = "paragraph") =>
    `<w:style w:type="${type}" w:styleId="${id}"><w:name w:val="${name}"/><w:rPr>${rPr}</w:rPr></w:style>`;
  const styles = (headingRPr: string) =>
    style("Heading1", "heading 1", headingRPr) +
    style("Strong", "Strong", "<w:b/>", "character") +
    style("Heading1Char", "Heading 1 Char", "<w:b/>", "character") +
    style("Heavy", "Heavy", "<w:b/>");
  const run = (rPr: string) => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}<w:t>word</w:t></w:r>`;
  const marks = async (paragraph: string, table: string) => {
    const draft = await importDocx({ body: `<w:p>${paragraph}</w:p>`, styles: table });
    const [block] = draft.project.entries[0].content.content!;
    expect(block.type).toBe("heading");
    return (block.content![0].marks ?? []).map((mark) => mark.type);
  };
  const heading = '<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>';
  const strong = '<w:rStyle w:val="Strong"/>';

  it.each([
    ["regular heading, a Strong word", "", strong, ["bold"]],
    ["regular heading, a word bolded by hand", "", "<w:b/>", ["bold"]],
    ["regular heading, a plain word", "", "", []],
    ["regular heading, a Strong word switched off by hand", "", `${strong}<w:b w:val="0"/>`, []],
    ["bold heading style, a plain word", "<w:b/>", "", []],
    ["bold heading style, a word bolded by hand", "<w:b/>", "<w:b/>", ["bold"]],
    ["bold heading style, a Strong word (Word draws it regular)", "<w:b/>", strong, []],
    ["bold heading style, its own linked character style", "<w:b/>", '<w:rStyle w:val="Heading1Char"/>', []],
  ])("%s", async (_name, headingRPr, rPr, expected) => {
    expect(await marks(heading + run(rPr), styles(headingRPr as string))).toEqual(expected);
  });

  it("our own Word file comes back with the heading bold the writer set, and no more", async () => {
    const project = newProject("Round trip");
    const one = { type: "text", text: "one", marks: [{ type: "bold" }] };
    project.entries[0].content = { type: "doc", content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Chapter " }, one] }] };
    project.entries[0].text = "Chapter one";
    const back = await previewDocx(await (await exportDocx(project)).arrayBuffer(), "back.docx");
    const chapter = back.project.entries[0].content.content!.find((block) => block.content?.[0].text === "Chapter ")!;
    expect(chapter.content!.map((piece) => [piece.text, (piece.marks ?? []).some((m) => m.type === "bold")])).toEqual([
      ["Chapter ", false],
      ["one", true],
    ]);
  });

  it("a heading made by its outline level takes the same rule from its paragraph style", async () => {
    const outlined = (id: string) => `<w:pPr><w:pStyle w:val="${id}"/><w:outlineLvl w:val="0"/></w:pPr>`;
    expect(await marks(outlined("Normal") + run(strong), styles(""))).toEqual(["bold"]);
    expect(await marks(outlined("Heavy") + run(""), styles(""))).toEqual([]);
  });
});

describe("words in the text that used to go without a word said", () => {
  it.each(["dir", "bdo"])("words inside w:%s come in, deleted ones among them do not", async (wrapper) => {
    const draft = await importDocx({ body: p(r("a "), `<w:${wrapper} w:val="rtl">${r("shalom")}<w:del>${r("no")}</w:del></w:${wrapper}>`, r(" b")) });
    expect(written(draft)).toBe("a shalom b");
  });

  it("two branches round whole runs and whole paragraphs: the fallback is read", async () => {
    const draft = await importDocx({ body: p(r("a "), either(r("new"), r("old"))) + either(p(r("newer")), p(r("older"))) });
    expect(written(draft)).toBe("a old\nolder");
  });

  it("two branches in a run: tabs and several pieces of the fallback", async () => {
    const draft = await importDocx({ body: p(r("a"), `<w:r>${either("<w:t>no</w:t>", "<w:tab/><w:t>b</w:t><w:noBreakHyphen/><w:t>c</w:t>")}</w:r>`) });
    expect(written(draft)).toBe("a b-c");
  });

  it("words with a reading guide above them come in, and the guide is said", async () => {
    const ruby = `<w:r><w:ruby><w:rubyPr/><w:rt>${r("かんじ")}</w:rt><w:rubyBase>${r("漢字", "<w:i/>")}</w:rubyBase></w:ruby></w:r>`;
    const draft = await importDocx({ body: p(r("a "), ruby, ref("footnote")), footnotes: noteXml("footnote", p(ruby)) });
    expect(written(draft)).toContain("a 漢字");
    expect(written(draft)).not.toContain("かんじ");
    expect(draft.project.entries[0].content.content![0].content![1].marks).toEqual([{ type: "italic" }]);
    expect(notes(draft)).toEqual(["漢字"]);
    expect(said(draft, /reading guides/i)).toBe(1);
  });

  const numbering =
    '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="upperRoman"/><w:lvlText w:val="Part %1"/></w:lvl></w:abstractNum>' +
    '<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="none"/></w:lvl></w:abstractNum>' +
    '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>';
  const numbered = (id: number) => `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr>`;
  const headed = (numPr = "") => `<w:p><w:pPr><w:pStyle w:val="Heading1"/>${numPr}</w:pPr>${r("Harbour")}</w:p>`;
  const headingStyle = (numPr = "") => `<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr>${numPr}</w:pPr></w:style>`;

  it.each([
    ["numbered by hand", headed(numbered(1)), headingStyle()],
    ["numbered by its style", headed(), headingStyle(numbered(1))],
    ["numbered by hand, in a table", `<w:tbl><w:tr><w:tc>${headed(numbered(1))}</w:tc></w:tr></w:tbl>`, headingStyle()],
  ])("a heading %s comes in as a heading, and the lost number is said", async (_name, body, styles) => {
    const draft = await importDocx({ body, styles, numbering });
    expect(written(draft)).toBe("Harbour");
    expect(JSON.stringify(draft.project.entries[0].content)).toContain('"type":"heading"');
    expect(JSON.stringify(draft.project.entries[0].content)).not.toContain("List");
    expect(said(draft, /heading numbers/i)).toBe(1);
  });

  it("a heading whose list draws no number says nothing", async () => {
    const draft = await importDocx({ body: headed(numbered(2)) + headed(numbered(0)), styles: headingStyle(), numbering });
    expect(said(draft, /heading numbers/i)).toBe(0);
  });

  it.each([
    ["an equation on its own line in a paragraph", p(r("a"), `<m:oMathPara ${M}>${equation}</m:oMathPara>`)],
    ["a chart or SmartArt", p(r("a"), drawing('<a:graphic xmlns:a="a"><a:graphicData/></a:graphic>'))],
    ["an embedded object", p(r("a"), '<w:r><w:object><v:shape xmlns:v="v"/></w:object></w:r>')],
    ["old WordArt", p(r("a"), '<w:r><w:pict><v:shape xmlns:v="v"><v:textpath string="SALE"/></v:shape></w:pict></w:r>')],
    ["a part of the file in another format", p(r("a")) + '<w:altChunk r:id="rId9" xmlns:r="r"/>'],
  ])("%s is said", async (_name, body) => {
    const draft = await importDocx({ body });
    expect(written(draft)).toBe("a");
    expect(said(draft, UNSUPPORTED)).toBe(1);
  });

  it("a text box is said once, as a text box", async () => {
    const draft = await importDocx({ body: p(r("a"), drawing(`<wps:txbx xmlns:wps="s"><w:txbxContent>${p(r("boxed"))}</w:txbxContent></wps:txbx>`)) });
    expect([said(draft, /Text boxes/), said(draft, UNSUPPORTED)]).toEqual([1, 0]);
  });
});
