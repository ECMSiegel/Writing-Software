// Rows, cells and paragraphs deleted under Track Changes stay out of the writing.
import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { importDocx, p, r, textIn } from "./docxTestKit";
import type { ImportDraft } from "./importLimits";

const tc = (inside: string, tcPr = "") => `<w:tc><w:tcPr>${tcPr}</w:tcPr>${inside}</w:tc>`;
const cell = (text: string, tcPr = "") => tc(p(r(text)), tcPr);
const row = (...cells: string[]) => `<w:tr>${cells.join("")}</w:tr>`;
const marked = (mark: string, ...cells: string[]) => `<w:tr><w:trPr>${mark}</w:trPr>${cells.join("")}</w:tr>`;
const gone = (...cells: string[]) => marked('<w:del w:id="9" w:author="x"/>', ...cells);
const table = (...rows: string[]) => `<w:tbl><w:tblPr/>${rows.join("")}</w:tbl>`;
const start = '<w:vMerge w:val="restart"/>';
const goesOn = "<w:vMerge/>";
const deletedCell = '<w:cellDel w:id="9" w:author="x"/>';
/** A paragraph whose mark is deleted too. */
const goneParagraph = (inside: string, pPr = "", mark = "del") =>
  `<w:p><w:pPr>${pPr}<w:rPr><w:${mark} w:id="9" w:author="x"/></w:rPr></w:pPr>${inside}</w:p>`;
const del = (text: string) => `<w:del w:id="9" w:author="x"><w:r><w:delText>${text}</w:delText></w:r></w:del>`;

const blocksOf = (draft: ImportDraft) => draft.project.entries[0].content.content!;
const tracked = (draft: ImportDraft) => draft.warnings.filter((w) => /tracked changes/.test(w)).length;
/** Each row's cells as "words" or "words xROWS" for a merged one. */
const grid = (t: JSONContent) =>
  t.content!.map((tr) => tr.content!.map((c) => textIn(c) + (c.attrs!.rowspan > 1 ? ` x${c.attrs!.rowspan}` : "")));

describe("a table row deleted under Track Changes", () => {
  it("stays out, and the notice is there though it is the only change", async () => {
    const draft = await importDocx({ body: table(row(cell("Current")), gone(cell("Obsolete"))) + p(r("Keep")) });
    expect(draft.project.entries[0].text).toBe("Current\nKeep");
    expect(grid(blocksOf(draft)[0])).toEqual([["Current"]]);
    expect(tracked(draft)).toBe(1);
  });

  it("an inserted row stays", async () => {
    const draft = await importDocx({ body: table(row(cell("Old")), marked('<w:ins w:id="9" w:author="x"/>', cell("New"))) });
    expect(grid(blocksOf(draft)[0])).toEqual([["Old"], ["New"]]);
  });

  it("a table with no row left goes", async () => {
    const draft = await importDocx({ body: p(r("Before")) + table(gone(cell("a")), gone(cell("b"))) + p(r("After")) });
    expect(blocksOf(draft).map((b) => b.type)).toEqual(["paragraph", "paragraph"]);
    expect(draft.counts.tables).toBe(0);
    expect(tracked(draft)).toBe(1);
  });

  it("in a table inside a cell too", async () => {
    const inner = table(row(cell("in")), gone(cell("out")));
    const draft = await importDocx({ body: table(row(tc(p(r("cell ")) + inner))) });
    expect(grid(blocksOf(draft)[0])).toEqual([["cell in"]]);
    expect(tracked(draft)).toBe(1);
  });

  it("in a table inside a footnote too", async () => {
    const draft = await importDocx({
      body: p(r("x"), '<w:r><w:footnoteReference w:id="1"/></w:r>'),
      footnotes: `<w:footnote w:id="1">${p(r("Figures"))}${table(row(cell("in")), gone(cell("out")))}</w:footnote>`,
    });
    expect(draft.project.research!.footnotes.map((n) => n.text)).toEqual(["Figures\n\nin"]);
  });

  it("the header row after a deleted first row is still a header", async () => {
    const draft = await importDocx({ body: table(gone(cell("a")), marked("<w:tblHeader/>", cell("Head")), row(cell("b"))) });
    expect(blocksOf(draft)[0].content!.map((tr) => tr.content![0].type)).toEqual(["tableHeader", "tableCell"]);
  });
});

describe("a deleted row inside a merged cell leaves a legal grid", () => {
  const two = (tcPr: string, left: string, right: string) => [cell(left, tcPr), cell(right)];

  it("in the middle and at the end the merged cell is a row shorter", async () => {
    const middle = table(row(...two(start, "A", "1")), gone(...two(goesOn, "", "2")), row(...two(goesOn, "", "3")));
    expect(grid(blocksOf(await importDocx({ body: middle }))[0])).toEqual([["A x2", "1"], ["3"]]);
    const end = table(row(...two(start, "A", "1")), gone(...two(goesOn, "", "2")), row(cell("B"), cell("3")));
    expect(grid(blocksOf(await importDocx({ body: end }))[0])).toEqual([["A", "1"], ["B", "3"]]);
  });

  it("at its first row the merged cell starts at the next, with the words that were not deleted", async () => {
    const body = table(
      row(...two(start, "A", "1")),
      row(...two(goesOn, "", "2")),
      gone(...two(start, "B", "3")),
      gone(...two(goesOn, "", "4")),
      row(...two(goesOn, "", "5")),
      row(...two(goesOn, "", "6")),
    );
    expect(grid(blocksOf(await importDocx({ body }))[0])).toEqual([["A x2", "1"], ["2"], ["B x2", "5"], ["6"]]);
  });

  it("words deleted in that first row do not come back", async () => {
    const body = table(row(...two(start, "A", "1")), gone(tc(p(del("B")), start), tc(p(del("2")))), row(...two(goesOn, "", "3")));
    expect(grid(blocksOf(await importDocx({ body }))[0])).toEqual([["A", "1"], ["", "3"]]);
  });

  it("at its first row, beside a deleted column, its words still move to the next row", async () => {
    const body = table(gone(cell("x", deletedCell), cell("B", start), cell("1")), row(cell("y", deletedCell), cell("", goesOn), cell("2")));
    expect(grid(blocksOf(await importDocx({ body }))[0])).toEqual([["B", "2"]]);
  });
});

describe("a table cell deleted under Track Changes", () => {
  it("a deleted column goes", async () => {
    const draft = await importDocx({ body: table(row(cell("a"), cell("x", deletedCell)), row(cell("b"), cell("y", deletedCell))) });
    expect(grid(blocksOf(draft)[0])).toEqual([["a"], ["b"]]);
    expect(tracked(draft)).toBe(1);
  });

  it("a row whose cells are all deleted goes, and one that lost a cell is filled up", async () => {
    const draft = await importDocx({
      body: table(row(cell("a"), cell("b")), row(cell("x", deletedCell), cell("y", deletedCell)), row(cell("z", deletedCell), cell("c"))),
    });
    expect(grid(blocksOf(draft)[0])).toEqual([["a", "b"], ["c", ""]]);
  });
});

describe("a paragraph deleted whole under Track Changes leaves no empty one behind", () => {
  it.each(["del"])("in the text (%s)", async (mark) => {
    const draft = await importDocx({ body: p(r("one")) + goneParagraph(del("gone"), "", mark) + p(r("two")) });
    expect(blocksOf(draft).map(textIn)).toEqual(["one", "two"]);
    expect(tracked(draft)).toBe(1);
  });

  it("in a list and in a cell", async () => {
    const list = '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>';
    const item = (text: string) => `<w:p><w:pPr>${list}</w:pPr>${r(text)}</w:p>`;
    const draft = await importDocx({
      body: item("one") + goneParagraph(del("gone"), list) + item("two") + table(row(tc(p(r("cell")) + goneParagraph(del("gone"))))),
    });
    const [items, t] = blocksOf(draft);
    expect(items.content!.map(textIn)).toEqual(["one", "two"]);
    expect(t.content![0].content![0].content).toHaveLength(1);
  });

  it("one that still has words, or an empty one that was not deleted, stays", async () => {
    const draft = await importDocx({ body: goneParagraph(del("gone") + r("kept")) + p() + p(r("two")) });
    expect(blocksOf(draft).map(textIn)).toEqual(["kept", "", "two"]);
  });
});
