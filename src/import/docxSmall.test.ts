import { describe, expect, it } from "vitest";
import { importDocx, p, r, textIn } from "./docxTestKit";

const blocks = async (body: string) => (await importDocx({ body })).project.entries[0].content.content ?? [];
const texts = (n: any, out: any[] = []): any[] => {
  if (n?.type === "text") out.push(n);
  for (const c of n?.content ?? []) texts(c, out);
  return out;
};
const fld = (type: string) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`;
const instr = (s: string) => `<w:r><w:instrText xml:space="preserve">${s}</w:instrText></w:r>`;
const linkOf = (n: any) => n.marks?.find((m: any) => m.type === "link")?.attrs?.href;

describe("small Word import fixes (WD-22)", () => {
  it("(b) a HYPERLINK field becomes a link on its result text", async () => {
    const b = await blocks(
      p(r("See "), fld("begin"), instr(' HYPERLINK "https://example.com/" '), fld("separate"), r("shown"), fld("end"), r(" after")),
    );
    const t = texts(b[0]);
    expect(textIn(b[0])).toBe("See shown after");
    expect(linkOf(t.find((x) => x.text === "shown"))).toBe("https://example.com/");
    expect(linkOf(t.find((x) => x.text === "See "))).toBeUndefined();
    expect(linkOf(t.find((x) => x.text === " after"))).toBeUndefined();
  });

  it("(b2) an internal (\\l) or non-http HYPERLINK field keeps the text with no link", async () => {
    const b = await blocks(
      p(fld("begin"), instr(' HYPERLINK \\l "bookmark" '), fld("separate"), r("inner"), fld("end")) +
        p(fld("begin"), instr(' HYPERLINK "file:///etc/passwd" '), fld("separate"), r("file"), fld("end")),
    );
    expect(b.map(textIn)).toEqual(["inner", "file"]);
    for (const x of b) expect(texts(x).some((t) => linkOf(t))).toBe(false);
  });

  it("(b4) a web address with a place in it (\\l) keeps both, with other switches around", async () => {
    const link = (code: string) => p(fld("begin"), instr(code), fld("separate"), r("both"), fld("end"));
    const b = await blocks(
      link(' HYPERLINK "https://example.com/" \\l "x" ') + link(' HYPERLINK "https://example.com/p" \\o "A tip" \\l "sec-2" \\h ') +
        link(' HYPERLINK "https://example.com/" \\o "see \\l here" ') + link(' HYPERLINK "https://example.com/" \\l sec-2 \\h '),
    );
    expect(b.map((x) => linkOf(texts(x)[0]))).toEqual(["https://example.com/#x", "https://example.com/p#sec-2", "https://example.com/", "https://example.com/#sec-2"]);
  });

  it("(b3) a field that is not a link keeps its result text and does not leak the instruction", async () => {
    const b = await blocks(p(fld("begin"), instr(" PAGE "), fld("separate"), r("3"), fld("end"), r(" x")));
    expect(textIn(b[0])).toBe("3 x");
    expect(texts(b[0]).some((t) => linkOf(t))).toBe(false);
  });

  it("(b5) words written in one run with a field's begin, separate or end are kept, each on its side of it", async () => {
    const run = (...inside: string[]) => `<w:r>${inside.join("")}</w:r>`;
    const t = (s: string) => `<w:t xml:space="preserve">${s}</w:t>`;
    const char = (type: string) => `<w:fldChar w:fldCharType="${type}"/>`;
    const code = (s: string) => `<w:instrText xml:space="preserve">${s}</w:instrText>`;
    const b = await blocks(
      p(run(t("Price includes "), char("begin")), instr(" MERGEFIELD Tax "), fld("separate"), r("VAT"), fld("end")) +
        p(run(t("See "), char("begin"), code(' HYPERLINK "https://example.com/" '), char("separate"), t("shown"), char("end"), t(" after"))) +
        // A field inside another's instruction: nothing before the outer result is shown.
        p(run(t("a "), char("begin"), code(" IF "), char("begin")), instr(" MERGEFIELD x "), run(char("separate"), t("hidden"), char("end"), code(' = 1 "yes" '), char("separate"), t("b"), char("end"), t(" c"))),
    );
    expect(b.map(textIn)).toEqual(["Price includes VAT", "See shown after", "a b c"]);
    expect(texts(b[1]).map((x) => [x.text, linkOf(x)])).toEqual([["See ", undefined], ["shown", "https://example.com/"], [" after", undefined]]);
  });

  const row = (header: boolean, text: string) =>
    `<w:tr>${header ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}<w:tc>${p(r(text))}</w:tc></w:tr>`;
  const tbl = (...rows: string[]) => `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="2000"/></w:tblGrid>${rows.join("")}</w:tbl>`;
  const rowKinds = async (t: string) => {
    const b = await blocks(t + p(r("end")));
    return b[0].content!.map((tr: any) => tr.content[0].type);
  };

  it("(c) two leading tblHeader rows are both header rows", async () => {
    expect(await rowKinds(tbl(row(true, "a"), row(true, "b"), row(false, "c")))).toEqual(["tableHeader", "tableHeader", "tableCell"]);
  });

  it("(c2) no header on row 0 means no header; a later header row is not one", async () => {
    expect(await rowKinds(tbl(row(false, "a"), row(true, "b")))).toEqual(["tableCell", "tableCell"]);
    expect(await rowKinds(tbl(row(true, "a"), row(false, "b"), row(true, "c")))).toEqual(["tableHeader", "tableCell", "tableCell"]);
  });
});
