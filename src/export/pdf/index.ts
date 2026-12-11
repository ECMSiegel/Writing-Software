import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb } from "pdf-lib";
import { paperPt } from "../../page/paper";
import { exportMargins } from "../../page/margins";
import type { AssetId, PendingAsset } from "../../assets/types";
import {
  documentBlocks,
  type Block,
  type ExportProject,
  type Inline,
} from "../document";
import { createEndnoteBlocks } from "../document/notes";
import { tocEntries } from "../document/toc";
import type { PdfFontFamily } from "../fonts";
import { defaultFontSource, type ExportFontSource } from "../fontSource";
import { projectLayout } from "../../layoutTraits";
import { citationStyleOf, listTitle } from "../../research/citationStyle";
import { withApaFormatting } from "../apaExport";
import { pageFooter, pageLabel, pageNumberingOf, romanNumeral } from "../pageLabel";
import { frontMatterBlockCount } from "../frontMatter";
import { loadFonts, pdfTypefaceVerdict, withDocumentFont, type PdfFontBytes } from "./fonts";
import { customTypeface } from "../../editor/documentFont";
import { paginate, type Line } from "./geometry";
import { embedImages } from "./images";
import { drawFooterText, drawPageLabel } from "./labels";
import { createNotes, noteParagraphs } from "./notes";
import { createBlockLines } from "./tables";
import { createText } from "./text";
import { contentsLines, contentsRuns } from "./toc";

export type { PdfFontBytes };
export async function exportPdf(
  formatted: ExportProject,
  injectedFontBytes?: PdfFontBytes,
  assets: Map<AssetId, PendingAsset> = new Map(),
  fontSource: ExportFontSource = defaultFontSource(),
): Promise<Blob> {
  // An APA project is formatted first (the same object back for Chicago); the exporter below reads only `project`.
  const project = await withApaFormatting(formatted);
  const layout = projectLayout(project);
  const apa = citationStyleOf(project.research) === "apa";
  const refTitle = listTitle(project.research);
  const d = documentBlocks(project, assets),
    s = d.settings,
    // Endnotes go after the body under a Notes heading; footnotes stay at each page's foot.
    bodyBlocks =
      s.notes === "end"
        ? [
            ...d.blocks,
            ...createEndnoteBlocks(
              d.notes,
              Object.fromEntries(project.entries.map((e) => [e.id, e.title])),
              s.noteNumbering,
            ),
          ]
        : d.blocks,
    pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const family: PdfFontFamily =
    s.font === "mono" ? "mono" : s.font === "sans" ? "sans" : "serif";
  // A chosen font goes on body text only when its file can be embedded; otherwise body text keeps the bundled serif.
  const chosen = customTypeface(s.font);
  const verdict = chosen
    ? pdfTypefaceVerdict(chosen, await fontSource.resolve(chosen, false, false).catch(() => null))
    : null;
  const bodyWithFont =
    verdict?.ok ? withDocumentFont(bodyBlocks, verdict.family) : bodyBlocks;
  const { segment, shapeError, embeddedFonts, font, embedUsed } = await loadFonts(
    pdf,
    family,
    injectedFontBytes,
    fontSource,
    bodyWithFont,
  );
  // The APA look (exports only): level 1 is centred, levels 2 and 3 sit on the left, level 3 and below are also
  // italic; all are bold at body size. A heading the writer aligned keeps its alignment.
  const apaHeading = (b: Block) => layout.headingLook === "apa" && b.kind === "heading";
  const mapBlock = (b: Block, bold = false): Block => ({
    ...b,
    ...(apaHeading(b) ? { align: b.align ?? ((b.level ?? 1) === 1 ? "center" : "left") } : {}),
    runs: b.runs.flatMap((r) =>
      segment({
        ...r,
        bold: r.bold || bold || b.kind === "heading",
        ...(apaHeading(b) && (b.level ?? 1) >= 3 ? { italic: true } : {}),
      }),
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
  const blocks = bodyWithFont.map((b) => mapBlock(b));
  const flatRuns = (b: Block): Inline[] => [
    ...b.runs,
    ...(b.table?.rows.flatMap((row) =>
      row.flatMap((cell) => cell.blocks.flatMap(flatRuns)),
    ) ?? []),
  ];
  // A contents page (setting off: none, and nothing below changes): headings of level 1 and 2.
  const entries = s.toc ? tocEntries(blocks) : [];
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
    ...segment({ text: refTitle, bold: true }, false),
    ...(entries.length ? contentsRuns(entries, segment) : []),
  ];
  const headerText = (s.pageHeaderText ?? "").trim();
  // Footer text, "page 3 of 12" and roman numerals (settings off: none of this changes).
  const numbering = pageNumberingOf(project);
  const frontBlocks = frontMatterBlockCount(project, assets);
  const rich = !!headerText || !!numbering.footerText || numbering.style === "n-of-total" || frontBlocks > 0;
  // Header text goes through the same shard selection as body text; its glyphs
  // (plus digits, space and "...") are embedded up front. Number-only labels skip this.
  const headerRuns = rich
    ? segment({ text: [headerText, numbering.footerText, "page of ivxlcdm 0123456789..."].filter(Boolean).join(" ") }, false)
    : [];
  await embedUsed([...allRuns, ...headerRuns]);
  const { width: paperWidth, height: paperHeight } = paperPt(
    project.pageLayout?.paper,
  );
  const margins = exportMargins(s),
    topMargin = margins.top * 72,
    bottomMargin = margins.bottom * 72,
    leftMargin = margins.left * 72,
    rightMargin = margins.right * 72,
    width = paperWidth - (margins.left + margins.right) * 72,
    height = paperHeight - (margins.top + margins.bottom) * 72,
    size = s.fontSize;
  const { wrap, measure, marker, drawTextLine } = createText(s, size, width, font, shapeError);
  const { cellPad, blockLines } = createBlockLines(
    s,
    size,
    width,
    height,
    wrap,
    marker,
    segment,
  );
  let lines: (Line | "break")[] = [];
  // The first line of each heading that the contents lists, and where the contents go: after the Chicago title page, or after the title line.
  const headLines: Line[] = [];
  let insertAt = 0;
  // The first line of the section where the body starts: front pages are the pages before it.
  let bodyHead: Line | undefined;
  blocks.forEach((b, i) => {
    const made = blockLines(b);
    if (frontBlocks > 0 && i === frontBlocks) {
      lines.push("break");
      bodyHead = made.find((l): l is Line => l !== "break");
    }
    if (entries.length && tocEntries([b]).length) headLines.push(made[0] as Line);
    lines.push(...made);
    if (b.kind === "pageBreak" && layout.titlePage && !insertAt) insertAt = lines.length;
    if (i === 0 && !layout.titlePage && project.title.trim()) insertAt = lines.length;
  });
  if (d.bibliography.length) {
    // The list heading starts a new page; APA centres it, sets entries at the body line spacing (36 pt hanging
    // indent) and leaves no blank line between them; Chicago keeps single spacing and a 10 pt gap.
    lines.push(
      "break",
      ...wrap(segment({ text: refTitle, bold: true })).map((l) => (apa ? { ...l, align: "center" } : l)),
    );
    for (const b of d.bibliography) {
      if (b.heading) {
        lines.push(
          ...wrap(segment({ text: b.text, bold: true })),
          ...(apa ? [] : [{ runs: [], height: 10, notes: [] }]),
        );
      } else {
        lines.push(
          ...wrap(
            b.parts.flatMap((p) => segment({ text: p.text, italic: p.italic })),
            size,
            apa ? s.lineSpacing : 1,
            0,
            true,
          ),
          ...(apa ? [] : [{ runs: [], height: 10, notes: [] }]),
        );
      }
    }
  }
  const { noteHeight, drawNotes, expandLines } = createNotes(d.notes, wrap, segment, font, leftMargin, bottomMargin);
  // A note taller than a page is cut into pieces (MY52); the lines are expanded once, before every paginate call.
  // A line with such a note is copied, so the contents point and the heading lines are found again by their runs.
  const sameLine = (a: Line, b: Line) => a === b || a.runs === b.runs;
  const insertMark: Line = { runs: [], height: 0, notes: [] };
  if (entries.length) lines.splice(insertAt, 0, insertMark);
  lines = expandLines(lines, height) as typeof lines;
  if (entries.length) {
    insertAt = lines.indexOf(insertMark);
    lines = lines.filter((l) => l !== insertMark);
  }
  let pages = paginate(lines, noteHeight, height);
  const frontPagesIn = (laid: { lines: Line[] }[]) =>
    bodyHead ? Math.max(0, laid.findIndex((p) => p.lines.some((l) => sameLine(l, bodyHead!)))) : 0;
  if (entries.length) {
    // The contents sit in front of later pages, so their numbers come from the final layout: lay out with the
    // numbers known so far, read where each heading landed, and repeat (three passes at most; the contents
    // always take the same room whatever the numbers, so the second pass already agrees).
    const label = (page: number, laidOut: { lines: Line[] }[]) => {
      const front = frontPagesIn(laidOut);
      if (front) return page < front ? romanNumeral(page + 1) : String(page - front + 1);
      return layout.titlePageUnnumbered ? (page ? String(page) : "") : String(page + 1);
    };
    const place = (numbers: string[]) =>
      paginate(
        [
          ...lines.slice(0, insertAt),
          ...contentsLines(entries, numbers, size, wrap, measure, segment),
          "break",
          ...lines.slice(insertAt),
        ],
        noteHeight,
        height,
      );
    let numbers = headLines.map(() => "0");
    pages = place(numbers);
    for (let pass = 0; pass < 3; pass++) {
      const next = headLines.map((h) => label(pages.findIndex((p) => p.lines.some((l) => sameLine(l, h))), pages));
      if (next.join("|") === numbers.join("|")) break;
      numbers = next;
      pages = place(numbers);
    }
  }
  const drawImage = await embedImages(pdf, blocks);
  const frontPages = frontPagesIn(pages);
  pages.forEach((p, index) => {
    const page = pdf.addPage([paperWidth, paperHeight]);
    let y = paperHeight - topMargin - size;
    for (const line of p.lines) {
      if (line.image)
        drawImage(
          page,
          line.image,
          leftMargin + (width - line.image.width) / 2,
          y + size - line.image.height - 6,
        );
      else if (line.row) {
        const top = y + size;
        const widths = line.row.colWidths;
        line.row.cells.forEach((cell) => {
          const x = leftMargin + widths.slice(0, cell.col).reduce((a, b) => a + b, 0);
          const cellWidth = widths.slice(cell.col, cell.col + cell.span).reduce((a, b) => a + b, 0);
          page.drawRectangle({
            x,
            y: top - cell.top - cell.height,
            width: cellWidth,
            height: cell.height,
            borderColor: rgb(0, 0, 0),
            borderWidth: 0.5,
          });
          let cy = top - cell.top - cellPad - size;
          for (const item of cell.items) {
            if (item.image)
              drawImage(page, item.image, x + cellPad, cy + size - item.image.height);
            else
              drawTextLine(page, item, x + cellPad, cy, cellWidth - cellPad * 2);
            cy -= item.height;
          }
        });
      } else drawTextLine(page, line, leftMargin, y, width);
      y -= line.height;
    }
    if (p.notes.length) drawNotes(page, p.notes);
    const pageText = pageLabel(s, layout, index, { style: numbering.style, frontPages, total: pages.length });
    const footerText = pageFooter(s, layout, index, numbering.footerText);
    if (footerText !== null)
      drawFooterText(page, footerText, s, paperWidth, {
        top: topMargin,
        right: rightMargin,
        bottom: bottomMargin,
        left: leftMargin,
      }, segment, font);
    if (pageText !== null)
      drawPageLabel(page, pageText, s, rich, paperWidth, paperHeight, {
        top: topMargin,
        right: rightMargin,
        bottom: bottomMargin,
        left: leftMargin,
      }, segment, font, embeddedFonts);
  });
  return new Blob([new Uint8Array(await pdf.save())], {
    type: "application/pdf",
  });
}
