import { describe, expect, it } from "vitest";
import "./docxTestKit";
import { W } from "./docxTestKit";
import { headingLevelOf, listOfStyle, paragraphLookOf, readStyles, runMarksOf, styleChain, styleKind } from "./docxStyles";

const styles = (inner: string) => readStyles(`<w:styles xmlns:w="${W}">${inner}</w:styles>`);
const st = (id: string, name: string, body = "", extra = "", type = "paragraph") =>
  `<w:style w:type="${type}" w:styleId="${id}"><w:name w:val="${name}"/>${extra}${body}</w:style>`;

describe("headingLevelOf", () => {
  const t = styles(
    st("Heading1", "heading 1") +
      st("Heading2", "heading 2") +
      st("MyHead", "My Head", "", '<w:basedOn w:val="Heading2"/>') +
      st("Outl", "Outl", '<w:pPr><w:outlineLvl w:val="2"/></w:pPr>') +
      st("Deep", "Deep", '<w:pPr><w:outlineLvl w:val="6"/></w:pPr>') +
      st("Title", "Title") +
      st("Subtitle", "Subtitle"),
  );
  it("reads names, inheritance and outline levels", () => {
    expect(headingLevelOf(t, "Heading1")).toBe(1);
    expect(headingLevelOf(t, "MyHead")).toBe(2);
    expect(headingLevelOf(t, "Outl")).toBe(3);
    expect(headingLevelOf(t, "Deep")).toBeUndefined();
    expect(headingLevelOf(t, "Title")).toBe(1);
    expect(headingLevelOf(t, "Subtitle")).toBeUndefined();
  });
});

describe("runMarksOf", () => {
  it("reads character styles, inheritance and overrides", () => {
    const t = styles(
      st("Strong", "Strong", "<w:rPr><w:b/></w:rPr>", "", "character") +
        st("Em", "Em", "<w:rPr><w:i/></w:rPr>", '<w:basedOn w:val="Strong"/>') +
        st("Plain", "Plain", '<w:rPr><w:b w:val="0"/></w:rPr>', '<w:basedOn w:val="Strong"/>'),
    );
    expect(runMarksOf(t, ["Strong"])).toEqual({ bold: true });
    expect(runMarksOf(t, ["Em"])).toEqual({ bold: true, italic: true });
    expect(runMarksOf(t, ["Plain"])).toEqual({ bold: false });
  });
});

describe("paragraphLookOf", () => {
  it("converts twips to points and skips Normal", () => {
    const t = styles(
      st("Normal", "Normal", '<w:pPr><w:ind w:left="9999"/></w:pPr>') +
        st("Body", "Body", '<w:pPr><w:ind w:left="720" w:firstLine="360"/><w:spacing w:before="240" w:after="120" w:line="360" w:lineRule="auto"/></w:pPr>', '<w:basedOn w:val="Normal"/>'),
    );
    expect(paragraphLookOf(t, "Body")).toEqual({ indentLeft: 36, firstLine: 18, before: 12, after: 6, line: 1.5 });
    expect(styleChain(t, "Body").map((s) => s.id)).toEqual(["Body"]);
  });
  it("survives a style that is its own ancestor", () => {
    const t = styles(st("A", "A", "", '<w:basedOn w:val="B"/>') + st("B", "B", "", '<w:basedOn w:val="A"/>'));
    expect(styleChain(t, "A").length).toBeLessThanOrEqual(20);
  });
});

describe("styleKind and listOfStyle", () => {
  it("names quotes in any case", () => {
    const t = styles(st("Q", "Quote") + st("B", "block text") + st("C", "Block Quotation") + st("D", "Other"));
    expect(["Q", "B", "C"].map((i) => styleKind(t, i))).toEqual(["quote", "quote", "quote"]);
    expect(styleKind(t, "D")).toBeUndefined();
  });
  it("reads numPr through the chain", () => {
    const t = styles(
      st("L", "List", '<w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="4"/></w:numPr></w:pPr>') +
        st("L2", "List 2", "", '<w:basedOn w:val="L"/>'),
    );
    expect(listOfStyle(t, "L2")).toEqual({ numId: "4", ilvl: 1 });
    expect(listOfStyle(t, "none")).toBeUndefined();
  });
});
