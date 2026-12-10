import { describe, expect, it } from "vitest";
import { importDocx, p, r } from "./docxTestKit";

const st = (id: string, name: string, body = "", extra = "", type = "paragraph") =>
  `<w:style w:type="${type}" w:styleId="${id}"><w:name w:val="${name}"/>${extra}${body}</w:style>`;
const para = (style: string, ...runs: string[]) => `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr>${runs.join("")}</w:p>`;
const run = (text: string, rPr: string) => r(text, rPr);

const blocksOf = async (parts: Parameters<typeof importDocx>[0]) => (await importDocx(parts)).project.entries[0].content.content ?? [];
const textIn = (n: any): string => (n?.type === "text" ? n.text : (n?.content ?? []).map(textIn).join(""));
const markTypes = (n: any) => (n.marks ?? []).map((m: any) => m.type);

describe("headings from Word styles (WD-17)", () => {
  const styles =
    st("Heading1", "heading 1") +
    st("Heading2", "heading 2") +
    st("Title", "Title") +
    st("MyHead", "My Head", "", '<w:basedOn w:val="Heading2"/>') +
    st("Plain", "Plain Text");

  it("(a) Title, a style based on Heading 2, and a direct outline level", async () => {
    const b = await blocksOf({
      body:
        para("Title", r("The Title")) +
        para("MyHead", r("Custom")) +
        `<w:p><w:pPr><w:pStyle w:val="Plain"/><w:outlineLvl w:val="1"/></w:pPr>${r("Outlined")}</w:p>` +
        para("Plain", r("Body")),
      styles,
    });
    expect(b.map((x) => x.type)).toEqual(["heading", "heading", "heading", "paragraph"]);
    expect(b.map((x) => x.attrs?.level)).toEqual([1, 2, 2, undefined]);
    expect(b.map(textIn)).toEqual(["The Title", "Custom", "Outlined", "Body"]);
  });

  it("(a2) the old Heading1 id with no styles.xml still imports as level 1", async () => {
    const b = await blocksOf({ body: para("Heading1", r("Old style")) });
    expect(b[0]).toMatchObject({ type: "heading", attrs: { level: 1 } });
  });

  it("(a3) a style that sets outline level 9 (body text) is not a heading", async () => {
    const b = await blocksOf({
      body: para("TOCHeading", r("Contents")),
      styles: st("Heading1", "heading 1") + st("TOCHeading", "TOC Heading", '<w:pPr><w:outlineLvl w:val="9"/></w:pPr>', '<w:basedOn w:val="Heading1"/>'),
    });
    expect(b[0].type).toBe("paragraph");
  });
});

describe("bold, italic, underline and strike from Word styles (WD-17)", () => {
  const styles =
    st("Strong", "Strong", "<w:rPr><w:b/></w:rPr>", "", "character") +
    st("Emph", "Emphasis", "<w:rPr><w:i/></w:rPr>", "", "character") +
    st("Slanted", "Slanted", "<w:rPr><w:i/></w:rPr>") +
    st("BoldPara", "Bold Para", "<w:rPr><w:b/></w:rPr>") +
    st("Heading1", "heading 1", "<w:rPr><w:b/><w:i/><w:color w:val=\"FF0000\"/><w:sz w:val=\"40\"/></w:rPr>") +
    st("Fancy", "Fancy", '<w:rPr><w:rFonts w:ascii="Papyrus"/><w:color w:val="FF0000"/><w:sz w:val="48"/><w:u w:val="single"/><w:strike/></w:rPr>', "", "character");

  it("(b) character style, paragraph style and a direct switch-off", async () => {
    const b = await blocksOf({
      body:
        p(`<w:r><w:rPr><w:rStyle w:val="Strong"/></w:rPr><w:t>bolded</w:t></w:r>`) +
        para("Slanted", r("slanted")) +
        para("BoldPara", run("off", '<w:b w:val="0"/>'), r(" on")) +
        p(r("plain")),
      styles,
    });
    expect(markTypes(b[0].content![0])).toEqual(["bold"]);
    expect(markTypes(b[1].content![0])).toEqual(["italic"]);
    expect(markTypes(b[2].content![0])).toEqual([]);
    expect(markTypes(b[2].content![1])).toEqual(["bold"]);
    expect(markTypes(b[3].content![0])).toEqual([]);
  });

  it("(c) a heading gains no bold from its style, but keeps italic and a direct bold", async () => {
    const b = await blocksOf({ body: para("Heading1", r("Chapter "), run("One", "<w:b/>")), styles });
    expect(b[0].type).toBe("heading");
    expect(markTypes(b[0].content![0])).toEqual(["italic"]);
    expect(markTypes(b[0].content![1])).toEqual(["bold", "italic"]);
  });

  it("(d) colours, fonts and sizes from styles are not copied; underline and strike are", async () => {
    const b = await blocksOf({
      body: p(`<w:r><w:rPr><w:rStyle w:val="Fancy"/></w:rPr><w:t>styled</w:t></w:r>`) + para("Heading1", r("Head")),
      styles,
    });
    expect(markTypes(b[0].content![0])).toEqual(["underline", "strike"]);
    expect(JSON.stringify(b)).not.toContain("textFormat");
    expect(JSON.stringify(b)).not.toContain("Papyrus");
  });

  it("(e) no styles.xml: nothing changes for runs", async () => {
    const b = await blocksOf({ body: p(r("a", "<w:b/>"), r("b")) });
    expect(markTypes(b[0].content![0])).toEqual(["bold"]);
    expect(markTypes(b[0].content![1])).toEqual([]);
  });

  it("every word still arrives", async () => {
    const b = await blocksOf({ body: para("Title", r("T one")) + para("Emph", r("two three")), styles: styles + st("Title", "Title") });
    expect(b.map(textIn).join(" ").split(/\s+/)).toEqual(["T", "one", "two", "three"]);
  });
});
