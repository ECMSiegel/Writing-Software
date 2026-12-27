import type { JSONContent } from "@tiptap/react";
import type { Block } from "./index";

export const cellPadding = 6;

// A table block; each cell's content is read back through `visit`.
export function tableBlock(
  node: JSONContent,
  maxWidth: number,
  out: Block[],
  visit: (
    node: JSONContent,
    list?: undefined,
    out?: Block[],
    maxWidth?: number,
  ) => void,
) {
    const rows = node.content ?? [];
    const { placed, columns } = placeCells(rows);
    const colWidths = columnWidths(rows, placed, columns);
    const unit = colWidths ? colWidths.reduce((a, b) => a + b, 0) : columns;
    const share = (col: number, span: number) =>
      (colWidths ? colWidths.slice(col, col + span).reduce((a, b) => a + b, 0) : span) / unit;
    out.push({
      kind: "table",
      runs: [],
      table: {
        columns,
        ...(colWidths ? { colWidths } : {}),
        rows: rows.map((row, r) =>
          (row.content ?? []).map((cell, c) => {
            const { col, colspan, rowspan } = placed[r][c];
            const cellWidth = maxWidth * share(col, colspan) - cellPadding * 2;
            const cellBlocks: Block[] = [];
            (cell.content ?? []).forEach((n) =>
              visit(n, undefined, cellBlocks, cellWidth),
            );
            return {
              header: cell.type === "tableHeader",
              blocks: cellBlocks,
              ...(colspan > 1 ? { colspan } : {}),
              ...(rowspan > 1 ? { rowspan } : {}),
            };
          }),
        ),
      },
    });
}

const span = (value: unknown) =>
  typeof value === "number" && Number.isInteger(value) ? Math.min(50, Math.max(1, value)) : 1;

/**
 * How many rows a table shows again on each page it runs on to, for Page view and both PDF engines. `groups` are the
 * runs of rows merged cells tie together, as [first row, row after the last]: the leading groups made only of header
 * cells repeat; a table that is all header repeats only its first.
 */
export function repeatedHeaderRows(groups: [number, number][], isHeaderRow: (row: number) => boolean): number {
  const leading = groups.findIndex(([start, end]) => !Array.from({ length: end - start }, (_, i) => start + i).every(isHeaderRow));
  const headers = groups.slice(0, leading < 0 ? 1 : leading);
  return headers.length ? headers[headers.length - 1][1] : 0;
}

/** Rows joined by a merged cell down form one group; `headerRows` is how many a continued table shows again. */
export function rowGroups(rows: { header: boolean }[][], placed: { rowspan: number }[][]) {
  const groups: [number, number][] = [];
  for (let start = 0, end = 1; start < rows.length; start = end, end = start + 1) {
    for (let r = start; r < end; r++)
      rows[r].forEach((_, c) => {
        end = Math.max(end, Math.min(rows.length, r + placed[r][c].rowspan));
      });
    groups.push([start, end]);
  }
  return { groups, headerRows: repeatedHeaderRows(groups, (r) => rows[r].length > 0 && rows[r].every((c) => c.header)) };
}

/** Where each cell starts (column index) once merged cells above it are counted, and how many columns the table has. */
export function placeSpans(rows: { colspan?: number; rowspan?: number }[][]) {
  const taken: boolean[][] = rows.map(() => []);
  let columns = 1;
  const placed = rows.map((row, r) =>
    row.map((cell) => {
      const colspan = span(cell.colspan);
      const rowspan = span(cell.rowspan);
      let col = 0;
      while (taken[r][col]) col++;
      for (let dr = 0; dr < rowspan && r + dr < rows.length; dr++)
        for (let dc = 0; dc < colspan; dc++) taken[r + dr][col + dc] = true;
      columns = Math.max(columns, col + colspan);
      return { col, colspan, rowspan };
    }),
  );
  return { placed, columns };
}

const placeCells = (rows: JSONContent[]) =>
  placeSpans(
    rows.map((row) =>
      (row.content ?? []).map((cell) => ({ colspan: cell.attrs?.colspan, rowspan: cell.attrs?.rowspan })),
    ),
  );

/** Column widths in points from the cells' dragged widths, or undefined when none were dragged. */
function columnWidths(
  rows: JSONContent[],
  placed: { col: number; colspan: number }[][],
  columns: number,
) {
  const known: number[] = Array(columns).fill(0);
  rows.forEach((row, r) =>
    (row.content ?? []).forEach((cell, c) => {
      const widths = cell.attrs?.colwidth;
      if (!Array.isArray(widths)) return;
      widths.forEach((w, i) => {
        const col = placed[r][c].col + i;
        if (typeof w === "number" && w > 0 && col < columns) known[col] = w * 0.75;
      });
    }),
  );
  const set = known.filter((w) => w > 0);
  if (!set.length) return undefined;
  const mean = set.reduce((a, b) => a + b, 0) / set.length;
  return known.map((w) => w || mean);
}
