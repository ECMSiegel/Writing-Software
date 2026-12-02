import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import type { JSONContent } from "@tiptap/core";
import { newProject } from "../model";
import { documentBlocks } from "./document";
import { exportDocx } from "./docx";
import { exportPdf } from "./pdf";
import { paginate, type Line } from "./pdf/geometry";
import { para, text } from "./media-fixtures";

const cell = (type: string, label: string, attrs: Record<string, unknown> = {}): JSONContent => ({
  type,
  attrs,
  content: [para(text(label))],
});
const projectWith = (...rows: JSONContent[][]) => {
  const p = newProject("Tables");
  p.entries[0].content = {
    type: "doc",
    content: [{ type: "table", content: rows.map((cells) => ({ type: "tableRow", content: cells })) }],
  };
  return p;
};
// A header row, a merged row, and a cell spanning two rows; widths 200/100/100 px.
const merged = () =>
  projectWith(
    [cell("tableHeader", "Head", { colspan: 3, colwidth: [200, 100, 100] })],
    [cell("tableCell", "Tall", { rowspan: 2, colwidth: [200] }), cell("tableCell", "B"), cell("tableCell", "C")],
    [cell("tableCell", "D"), cell("tableCell", "E")],
  );

describe("table spans and widths in the exported document", () => {
  it("counts columns with merged cells and keeps dragged widths", () => {
    const d = documentBlocks(merged());
    const t = d.blocks.find((b) => b.table)!.table!;
    expect(t.columns).toBe(3);
    expect(t.rows[0][0]).toMatchObject({ header: true, colspan: 3 });
    expect(t.rows[1][0]).toMatchObject({ rowspan: 2 });
    expect(t.rows[1][1]).not.toHaveProperty("colspan");
    expect(t.colWidths).toEqual([150, 75, 75]);
  });

  it("leaves tables without merged cells or dragged widths exactly as before", () => {
    const p = projectWith([cell("tableCell", "a"), cell("tableCell", "b")]);
    const t = documentBlocks(p).blocks.find((b) => b.table)!.table!;
    expect(JSON.stringify(t.rows[0][0])).not.toMatch(/colspan|rowspan/);
    expect(t).not.toHaveProperty("colWidths");
  });
});

describe("Word tables", () => {
  it("writes spans, vertical merges, a repeating header row and proportional widths", async () => {
    const zip = await JSZip.loadAsync(await (await exportDocx(merged())).arrayBuffer());
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain('<w:gridSpan w:val="3"/>');
    expect(xml).toContain('<w:vMerge w:val="restart"/>');
    expect(xml).toContain('<w:vMerge w:val="continue"/>');
    expect(xml).toContain("<w:tblHeader/>");
    const grid = [...xml.matchAll(/<w:gridCol w:w="(\d+)"/g)].map((m) => Number(m[1]));
    expect(grid).toHaveLength(3);
    expect(grid[0] / grid[1]).toBeCloseTo(2, 1);
  });
});

describe("PDF tables", () => {
  const row = (table: number, header: boolean, height = 100): Line => ({
    runs: [],
    height,
    notes: [],
    row: { colWidths: [100], cells: [], table, header },
  });

  it("starts each continued page with the table's header row again", () => {
    const pages = paginate([row(1, true, 50), row(1, false), row(1, false), row(1, false)], () => 0, 260);
    expect(pages.map((p) => p.lines.map((l) => (l.row!.header ? "H" : "b")).join(""))).toEqual(["Hbb", "Hb"]);
  });

  it("does not repeat a header when the next page begins a different table or the header will not fit", () => {
    const other = paginate([row(1, true, 50), row(1, false, 200), row(2, false, 200)], () => 0, 260);
    expect(other.map((p) => p.lines.length)).toEqual([2, 1]);
    const tight = paginate([row(1, true, 200), row(1, false, 100), row(1, false, 100)], () => 0, 260);
    expect(tight.map((p) => p.lines.length)).toEqual([1, 2]);
  });

  it("exports a long merged table over several pages", async () => {
    const rows = [[cell("tableHeader", "Head", { colspan: 2 })]];
    for (let i = 0; i < 80; i++) rows.push([cell("tableCell", `Row ${i}`, { rowspan: 2 }), cell("tableCell", "x")], [cell("tableCell", "y")]);
    const pdf = await PDFDocument.load(await (await exportPdf(projectWith(...rows))).arrayBuffer());
    expect(pdf.getPageCount()).toBeGreaterThan(1);
  });
});
