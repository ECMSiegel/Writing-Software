import { marker, type Block } from "../document";
import type { DocumentSettings } from "../../research/types";
import type { Inline } from "../document";
import type { Line } from "./geometry";
import type { Wrap } from "./text";
import { placeSpans, rowGroups } from "../document/tables";

// Turns a block into page lines; tables become one line per row.
export function createBlockLines(
  s: DocumentSettings,
  size: number,
  width: number,
  height: number,
  wrap: Wrap,
  segment: (r: Inline, useCustomFont?: boolean) => Inline[],
) {
  const cellPad = 4;
  let tables = 0;
  const blockLines = (
    b: Block,
    rightExtra = 0,
    inCell = false,
  ): (Line | "break")[] => {
    if (b.kind === "pageBreak") return inCell ? [] : ["break"];
    if (b.image)
      return [{ runs: [], height: b.image.height + 12, notes: [], image: b.image, keepNext: b.keepNext }];
    if (b.table) {
      if (inCell)
        throw new Error(
          "Tables inside table cells are not supported in PDF export. Export DOCX instead.",
        );
      const table = b.table;
      const id = tables++;
      const { placed } = placeSpans(table.rows);
      // Dragged column widths scale to the text width; otherwise every column is the same.
      const known = table.colWidths;
      const total = known?.reduce((x, y) => x + y, 0) ?? 0;
      const colWidths = known
        ? known.map((w) => (w / total) * width)
        : Array.from({ length: table.columns }, () => width / table.columns);
      const cellWidth = (col: number, span: number) =>
        colWidths.slice(col, col + span).reduce((x, y) => x + y, 0);
      // Rows joined by a merged cell down are drawn as one block, so a page break never splits them.
      const { groups, headerRows } = rowGroups(table.rows, placed);
      const result: Line[] = [{ runs: [], height: 6, notes: [] }];
      groups.forEach(([start, end]) => {
        const cells: { items: Line[]; col: number; span: number; top: number; height: number }[] = [];
        const need: { row: number; rows: number; height: number; cell: number }[] = [];
        const rowHeights = Array.from({ length: end - start }, () => size + cellPad * 2);
        table.rows.slice(start, end).forEach((row, i) =>
          row.forEach((cell, c) => {
            const { col, colspan, rowspan } = placed[start + i][c];
            const inner = cellWidth(col, colspan) - cellPad * 2;
            if (inner < 24)
              throw new Error(
                "A table has too many columns to fit on a PDF page. Remove columns or export DOCX.",
              );
            const items = cell.blocks.flatMap((cb) => blockLines(cb, width - inner, true)) as Line[];
            const height = items.reduce((sum, l) => sum + l.height, 0) + cellPad * 2;
            need.push({ row: i, rows: Math.min(rowspan, end - start - i), height, cell: cells.length });
            cells.push({ items, col, span: colspan, top: 0, height: 0 });
          }),
        );
        // A one-row cell sets its row's height; a taller merged cell stretches the last row it covers.
        need.filter((n) => n.rows === 1).forEach((n) => (rowHeights[n.row] = Math.max(rowHeights[n.row], n.height)));
        need.filter((n) => n.rows > 1).forEach((n) => {
          const have = rowHeights.slice(n.row, n.row + n.rows).reduce((x, y) => x + y, 0);
          if (n.height > have) rowHeights[n.row + n.rows - 1] += n.height - have;
        });
        need.forEach((n) => {
          cells[n.cell].top = rowHeights.slice(0, n.row).reduce((x, y) => x + y, 0);
          cells[n.cell].height = rowHeights.slice(n.row, n.row + n.rows).reduce((x, y) => x + y, 0);
        });
        const rowHeight = rowHeights.reduce((x, y) => x + y, 0);
        if (rowHeight > height)
          throw new Error(
            "A table row is taller than one PDF page. Shorten the row or export DOCX.",
          );
        result.push({
          runs: [],
          height: rowHeight,
          notes: cells.flatMap((c) => c.items.flatMap((l) => l.notes)),
          row: { colWidths, cells, table: id, header: start < headerRows },
        });
      });
      result.push({ runs: [], height: 6, notes: [] });
      return result;
    }
    const rows = wrap(
      [...(marker(b) ? segment({ text: marker(b) }) : []), ...b.runs],
      size,
      b.lineHeight ?? s.lineSpacing,
      b.firstLineIndent ??
        (s.firstLineIndent && !inCell && b.kind === "paragraph" && !b.list ? 36 : 0),
      false,
      (b.indentLeft ?? 0) + (b.list ? 18 + 18 * b.list.level : 0),
      (b.indentRight ?? 0) + rightExtra,
    ).map((l) => ({ ...l, align: b.align }));
    const result: Line[] = [];
    if (b.spaceBefore)
      result.push({ runs: [], height: b.spaceBefore, notes: [] });
    result.push(...rows);
    if (b.spaceAfter)
      result.push({ runs: [], height: b.spaceAfter, notes: [] });
    return result;
  };
  return { cellPad, blockLines };
}
