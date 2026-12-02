import { Paragraph, Table, TableCell, TableRow, WidthType } from "docx";
import { paperPt } from "../../page/paper";
import type { PaperId } from "../../editor/formatting";
import type { Block } from "../document";
import { placeSpans } from "../document/tables";

// Word's text width in twips for a page of this paper and margin.
export const tableWidth = (paper: PaperId | undefined, leftInches: number, rightInches: number) =>
  Math.round((paperPt(paper).width - (leftInches + rightInches) * 72) * 20);

export const createBlockToDocx = (
  paragraph: (b: Block, inCell: boolean) => Paragraph,
  tableWidthTwips: number,
) => {
  const blockToDocx = (b: Block, inCell: boolean): Paragraph | Table => {
    if (!b.table) return paragraph(b, inCell);
    const { placed } = placeSpans(b.table.rows);
    const { colWidths } = b.table;
    const total = colWidths?.reduce((x, y) => x + y, 0) ?? 0;
    // Dragged widths scale to the text width; otherwise every column is the same.
    const columnWidths = colWidths
      ? colWidths.map((w) => Math.floor((w / total) * tableWidthTwips))
      : Array.from({ length: b.table.columns }, () => Math.floor(tableWidthTwips / b.table!.columns));
    const lastHeader = b.table.rows.findIndex((r) => !(r.length > 0 && r.every((c) => c.header)));
    // Leading all-header rows repeat on every page; a table that is all header repeats only its first row.
    const headerRows = lastHeader < 0 ? 1 : lastHeader;
    return new Table({
      width: { size: tableWidthTwips, type: WidthType.DXA },
      columnWidths,
      rows: b.table.rows.map(
        (row, index) =>
        new TableRow({
          tableHeader: index < headerRows,
          cantSplit: true,
          children: row.map(
            (cell, c) => {
              const { col, colspan, rowspan } = placed[index][c];
              return new TableCell({
                width: {
                  size: columnWidths.slice(col, col + colspan).reduce((x, y) => x + y, 0),
                  type: WidthType.DXA,
                },
                ...(colspan > 1 ? { columnSpan: colspan } : {}),
                ...(rowspan > 1 ? { rowSpan: rowspan } : {}),
                children: cell.blocks.length
                  ? cell.blocks.map((cb) =>
                      cell.header && !cb.image
                        ? paragraph(
                            { ...cb, runs: cb.runs.map((r) => ({ ...r, bold: true })) },
                            true,
                          )
                        : paragraph(cb, true),
                    )
                  : [new Paragraph({})],
              });
            },
          ),
        }),
      ),
    });
  };
  return blockToDocx;
};
