import type { Block } from "../document";
import type { DocumentSettings } from "../../research/types";
import type { Inline } from "../document";
import type { Line } from "./geometry";

// Turns a block into page lines; tables become one line per row.
export function createBlockLines(
  s: DocumentSettings,
  size: number,
  width: number,
  height: number,
  wrap: (
    runs: Inline[],
    lineSize?: number,
    lineSpacing?: number,
    firstIndent?: number,
    hanging?: boolean,
    leftIndent?: number,
    rightIndent?: number,
  ) => Line[],
  marker: (block: Block) => string,
  segment: (r: Inline, useCustomFont?: boolean) => Inline[],
) {
  const cellPad = 4;
  const blockLines = (
    b: Block,
    rightExtra = 0,
    inCell = false,
  ): (Line | "break")[] => {
    if (b.kind === "pageBreak") return inCell ? [] : ["break"];
    if (b.image)
      return [{ runs: [], height: b.image.height + 12, notes: [], image: b.image }];
    if (b.table) {
      if (inCell)
        throw new Error(
          "Tables inside table cells are not supported in PDF export. Export DOCX instead.",
        );
      const table = b.table;
      const colWidth = width / table.columns;
      const inner = colWidth - cellPad * 2;
      if (inner < 24)
        throw new Error(
          "A table has too many columns to fit on a PDF page. Remove columns or export DOCX.",
        );
      const result: Line[] = [{ runs: [], height: 6, notes: [] }];
      for (const row of table.rows) {
        const cells = row.map((cell) => ({
          items: cell.blocks.flatMap((cb) =>
            blockLines(cb, width - inner, true),
          ) as Line[],
        }));
        const content = Math.max(
          size,
          ...cells.map((c) => c.items.reduce((sum, l) => sum + l.height, 0)),
        );
        const rowHeight = content + cellPad * 2;
        if (rowHeight > height)
          throw new Error(
            "A table row is taller than one PDF page. Shorten the row or export DOCX.",
          );
        result.push({
          runs: [],
          height: rowHeight,
          notes: cells.flatMap((c) => c.items.flatMap((l) => l.notes)),
          row: { colWidth, cells },
        });
      }
      result.push({ runs: [], height: 6, notes: [] });
      return result;
    }
    const rows = wrap(
      [...(marker(b) ? segment({ text: marker(b) }) : []), ...b.runs],
      size,
      b.lineHeight ?? s.lineSpacing,
      b.firstLineIndent ??
        (s.firstLineIndent && !inCell && b.kind === "paragraph" ? 36 : 0),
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
