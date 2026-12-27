import type { JSONContent } from "@tiptap/core";

const cell = (type: string, text: string, attrs: object = {}): JSONContent => ({ type, attrs, content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const table = (...rows: JSONContent[][]): JSONContent => ({ type: "table", content: rows.map((content) => ({ type: "tableRow", content })) });

/** A 2x3 header table, then a 50-row table whose th H1 spans 49 rows: no cells can be pasted at H0. */
export const stuckTables = [
  table(
    ["F0", "F1", "F2"].map((t) => cell("tableHeader", t)),
    ["f0", "f1", "f2"].map((t) => cell("tableCell", t)),
  ),
  table(
    [cell("tableHeader", "H0"), cell("tableHeader", "H1", { rowspan: 49 })],
    ...Array.from({ length: 48 }, (_, i) => [cell("tableCell", `r${i + 1}`)]),
    [cell("tableCell", "L0"), cell("tableCell", "L1")],
  ),
];
