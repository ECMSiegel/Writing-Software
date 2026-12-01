import { Paragraph, Table, TableCell, TableRow, WidthType } from "docx";
import { paperPt } from "../../page/paper";
import type { PaperId } from "../../editor/formatting";
import type { Block } from "../document";

// Word's text width in twips for a page of this paper and margin.
export const tableWidth = (paper: PaperId | undefined, marginInches: number) =>
  Math.round((paperPt(paper).width - marginInches * 144) * 20);

export const createBlockToDocx = (
  paragraph: (b: Block, inCell: boolean) => Paragraph,
  tableWidthTwips: number,
) => {
  const blockToDocx = (b: Block, inCell: boolean): Paragraph | Table => {
    if (!b.table) return paragraph(b, inCell);
    const columnWidth = Math.floor(tableWidthTwips / b.table.columns);
    return new Table({
      width: { size: tableWidthTwips, type: WidthType.DXA },
      columnWidths: Array.from({ length: b.table.columns }, () => columnWidth),
      rows: b.table.rows.map((row, index) => {
        const header = index === 0 && row.length > 0 && row.every((c) => c.header);
        return new TableRow({
          tableHeader: header,
          cantSplit: true,
          children: row.map(
            (cell) =>
              new TableCell({
                width: { size: columnWidth, type: WidthType.DXA },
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
              }),
          ),
        });
      }),
    });
  };
  return blockToDocx;
};
