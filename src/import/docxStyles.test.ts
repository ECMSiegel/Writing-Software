import { describe, expect, it } from "vitest";
import { W } from "./docxTestKit";
import { headingLevelOf, listOfStyle, paragraphLookOf, readStyles, runMarksOf, styleChain, styleKind } from "./docxStyles";
import { vi } from "vitest";
import { importDocx } from "./docxTestKit";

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

// NOTE16: a file may name Word's namespace as it likes. The parser stand-in also answers for an attribute by its name
// without the prefix, which a browser does not: here it is held to the browser's way while the file is read.
describe("a Word file that does not call its namespace w", () => {
  it("keeps its styles, its comments' authors and dates, and its footnotes", async () => {
    const probe = new DOMParser().parseFromString("<a/>", "application/xml");
    const element = Object.getPrototypeOf(probe.documentElement) as Element;
    const plain = element.getAttribute;
    vi.spyOn(element, "getAttribute").mockImplementation(function (this: Element, name: string) {
      const names = (this.attributes as unknown as { name: string }[]).map((a) => a.name);
      return !name.includes(":") && names.some((n) => n.endsWith(`:${name}`)) ? null : plain.call(this, name);
    });
    vi.spyOn(element, "getAttributeNS").mockImplementation(function (this: Element, _ns: string | null, name: string) {
      return plain.call(this, name);
    });
    try {
      const part = (root: string, inner: string) => `<x:${root} xmlns:x="${W}">${inner}</x:${root}>`;
      const words = (text: string) => `<x:r><x:t>${text}</x:t></x:r>`;
      const draft = await importDocx({
        body: "",
        extra: {
          "word/document.xml": part("document", `<x:body><x:p><x:pPr><x:pStyle x:val="S7"/></x:pPr>${words("Harbour")}</x:p>` +
            `<x:p><x:commentRangeStart x:id="0"/>${words("tide")}<x:commentRangeEnd x:id="0"/><x:r><x:footnoteReference x:id="1"/></x:r></x:p></x:body>`),
          "word/styles.xml": part("styles", '<x:style x:type="paragraph" x:styleId="S7"><x:name x:val="heading 2"/></x:style>'),
          "word/comments.xml": part("comments", `<x:comment x:id="0" x:author="Ann" x:date="2026-01-02T03:04:05Z"><x:p>${words("Which?")}</x:p></x:comment>`),
          "word/footnotes.xml": part("footnotes", `<x:footnote x:id="1"><x:p>${words("The note.")}</x:p></x:footnote>`),
        },
      });
      const [first, second] = draft.project.entries[0].content.content!;
      expect([first.type, first.attrs?.level]).toEqual(["heading", 2]);
      expect(draft.project.annotations?.map((a) => a.text)).toEqual(["Ann: Which?"]);
      expect(second.content?.map((n) => n.type)).toEqual(["text", "footnoteReference"]);
      expect(draft.project.research?.footnotes?.map((f) => f.text)).toEqual(["The note."]);
    } finally {
      vi.restoreAllMocks();
    }
  });
});
