import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb } from "pdf-lib";
import { paperPt } from "../../page/paper";
import type { AssetId, PendingAsset } from "../../assets/types";
import {
  documentBlocks,
  type Block,
  type ExportProject,
  type Inline,
} from "../document";
import type { PdfFontFamily } from "../fonts";
import { defaultFontSource, type ExportFontSource } from "../fontSource";
import { pageLabel } from "../pageLabel";
import { loadFonts, type PdfFontBytes } from "./fonts";
import { paginate, type Line } from "./geometry";
import { embedImages } from "./images";
import { drawPageLabel } from "./labels";
import { createNotes, noteParagraphs } from "./notes";
import { createBlockLines } from "./tables";
import { createText } from "./text";

export type { PdfFontBytes };
export async function exportPdf(
  project: ExportProject,
  injectedFontBytes?: PdfFontBytes,
  assets: Map<AssetId, PendingAsset> = new Map(),
  fontSource: ExportFontSource = defaultFontSource(),
): Promise<Blob> {
  const d = documentBlocks(project, assets),
    s = d.settings,
    pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const family: PdfFontFamily =
    s.font === "mono" ? "mono" : s.font === "sans" ? "sans" : "serif";
  const { segment, shapeError, embeddedFonts, font, embedUsed } = await loadFonts(
    pdf,
    family,
    injectedFontBytes,
    fontSource,
    d.blocks,
  );
  const mapBlock = (b: Block, bold = false): Block => ({
    ...b,
    runs: b.runs.flatMap((r) =>
      segment({ ...r, bold: r.bold || bold || b.kind === "heading" }),
    ),
    ...(b.table
      ? {
          table: {
            ...b.table,
            rows: b.table.rows.map((row) =>
              row.map((cell) => ({
                ...cell,
                blocks: cell.blocks.map((cb) => mapBlock(cb, cell.header)),
              })),
            ),
          },
        }
      : {}),
  });
  const blocks = d.blocks.map((b) => mapBlock(b));
  const flatRuns = (b: Block): Inline[] => [
    ...b.runs,
    ...(b.table?.rows.flatMap((row) =>
      row.flatMap((cell) => cell.blocks.flatMap(flatRuns)),
    ) ?? []),
  ];
  const allRuns = [
    ...blocks.flatMap(flatRuns),
    ...d.notes.flatMap((n) =>
      noteParagraphs(n.parts).flatMap((para) =>
        para.flatMap((run) => segment(run, false)),
      ),
    ),
    ...d.bibliography.flatMap((b) =>
      b.parts.flatMap((run) => segment(run, false)),
    ),
    ...segment({ text: "Bibliography", bold: true }, false),
  ];
  const headerText = (s.pageHeaderText ?? "").trim();
  // Header text goes through the same shard selection as body text; its glyphs
  // (plus digits, space and "...") are embedded up front. Number-only labels skip this.
  const headerRuns = headerText
    ? segment({ text: headerText + " 0123456789..." }, false)
    : [];
  await embedUsed([...allRuns, ...headerRuns]);
  const { width: paperWidth, height: paperHeight } = paperPt(
    project.pageLayout?.paper,
  );
  const margin = s.marginInches * 72,
    width = paperWidth - margin * 2,
    height = paperHeight - margin * 2,
    size = s.fontSize;
  const { wrap, marker, drawTextLine } = createText(s, size, width, font, shapeError);
  const { cellPad, blockLines } = createBlockLines(
    s,
    size,
    width,
    height,
    wrap,
    marker,
    segment,
  );
  const lines: (Line | "break")[] = blocks.flatMap((b) => blockLines(b));
  if (d.bibliography.length) {
    lines.push("break", ...wrap(segment({ text: "Bibliography", bold: true })));
    for (const b of d.bibliography) {
      if (b.heading) {
        lines.push(
          ...wrap(segment({ text: b.text, bold: true })),
          { runs: [], height: 10, notes: [] },
        );
      } else {
        lines.push(
          ...wrap(
            b.parts.flatMap((p) => segment({ text: p.text, italic: p.italic })),
            size,
            1,
            0,
            true,
          ),
          { runs: [], height: 10, notes: [] },
        );
      }
    }
  }
  const { noteHeight, drawNotes } = createNotes(d.notes, wrap, segment, font, margin);
  const pages = paginate(lines, noteHeight, height);
  const drawImage = await embedImages(pdf, blocks);
  pages.forEach((p, index) => {
    const page = pdf.addPage([paperWidth, paperHeight]);
    let y = paperHeight - margin - size;
    for (const line of p.lines) {
      if (line.image)
        drawImage(
          page,
          line.image,
          margin + (width - line.image.width) / 2,
          y + size - line.image.height - 6,
        );
      else if (line.row) {
        const top = y + size;
        line.row.cells.forEach((cell, column) => {
          const x = margin + column * line.row!.colWidth;
          page.drawRectangle({
            x,
            y: top - line.height,
            width: line.row!.colWidth,
            height: line.height,
            borderColor: rgb(0, 0, 0),
            borderWidth: 0.5,
          });
          let cy = top - cellPad - size;
          for (const item of cell.items) {
            if (item.image)
              drawImage(page, item.image, x + cellPad, cy + size - item.image.height);
            else
              drawTextLine(page, item, x + cellPad, cy, line.row!.colWidth - cellPad * 2);
            cy -= item.height;
          }
        });
      } else drawTextLine(page, line, margin, y, width);
      y -= line.height;
    }
    if (p.notes.length) drawNotes(page, p.notes);
    const pageText = pageLabel(s, project.templateId, index);
    if (pageText !== null)
      drawPageLabel(page, pageText, s, headerText, paperWidth, paperHeight, margin, segment, font, embeddedFonts);
  });
  return new Blob([new Uint8Array(await pdf.save())], {
    type: "application/pdf",
  });
}
