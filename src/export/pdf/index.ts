import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb } from "pdf-lib";
import { paperPt } from "../../page/paper";
import { exportMargins } from "../../page/margins";
import type { AssetId, PendingAsset } from "../../assets/types";
import {
  allBlocks,
  documentBlocks,
  type Block,
  type ExportProject,
  type Inline,
} from "../document";
import { createEndnoteBlocks } from "../document/notes";
import { contentsEntries, tocEntries } from "../document/toc";
import type { PdfFontFamily } from "../fonts";
import { defaultFontSource, type ExportFontSource } from "../fontSource";
import { projectLayout } from "../../layoutTraits";
import { citationStyleOf, listTitle } from "../../research/citationStyle";
import { withApaFormatting } from "../apaExport";
import { pageFooter, pageHeaderBand, pageLabel, pageNumberLabel, pageNumberingOf, numberOf } from "../pageLabel";
import { frontMatterBlockCount } from "../frontMatter";
import { inFamily, loadFonts, mapRuns, withDocumentFont, type PdfFontBytes } from "./fonts";
import { pdfTypefaceVerdict } from "./typeface";
import { customTypeface } from "../../editor/documentFont";
import { paginate, type Flow, type Line } from "./geometry";
import { embedImages } from "./images";
import { drawFooterText, drawPageLabel } from "./labels";
import { createNotes, noteParagraphs } from "./notes";
import { createBlockLines } from "./tables";
import { createText } from "./text";
import { contentsLines } from "./toc";

export type { PdfFontBytes };
/** What an engine learns while it lays a PDF out: the pages before the body, null when it cannot tell. */
export type PdfFacts = { frontPages: number | null };
export async function exportPdf(
  formatted: ExportProject,
  injectedFontBytes?: PdfFontBytes,
  assets: Map<AssetId, PendingAsset> = new Map(),
  fontSource: ExportFontSource = defaultFontSource(),
  onFacts?: (facts: PdfFacts) => void,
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
        ? [...d.blocks, ...createEndnoteBlocks(d.notes)]
        : d.blocks,
    pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const family: PdfFontFamily =
    s.font === "mono" ? "mono" : s.font === "sans" ? "sans" : "serif";
  // A chosen font is used only when its file can be embedded; otherwise the bundled serif stays.
  const chosen = customTypeface(s.font);
  const verdict = chosen
    ? pdfTypefaceVerdict(chosen, await fontSource.resolve(chosen, false, false).catch(() => null))
    : null;
  // The APA look (exports only): level 1 is centred, levels 2 and 3 sit on the left, level 3 and below are also
  // italic; all are bold at body size. A heading the writer aligned keeps its alignment.
  const apaHeading = (b: Block) => layout.headingLook === "apa" && b.kind === "heading";
  // The italic goes on before the fonts are read, so a chosen font's bold italic is embedded too.
  const bodyWithFont = mapRuns(
    verdict?.ok ? withDocumentFont(bodyBlocks, verdict.family) : bodyBlocks,
    (r, b) => (apaHeading(b) && (b.level ?? 1) >= 3 ? { ...r, italic: true } : r),
  );
  // Outside the body, words of a right-to-left or joined script stay refused: nothing here orders or joins them.
  const unordered = /[\u0590-\u0E3E\u0E40-\u109F\u1780-\u18AF\uFB1D-\uFDFF\uFE70-\uFEFC]/;
  const inFont = (r: Inline) => (verdict?.ok && !unordered.test(r.text) ? inFamily(r, verdict.family) : r);
  // A contents page (setting off, or no typed heading: none): headings of level 1 and 2, then the list after them.
  const entries = s.toc ? contentsEntries(bodyWithFont, { list: d.bibliography.length ? refTitle : undefined }) : [];
  // What is drawn besides the body and in its typeface; the margin labels keep the bundled one.
  const otherRuns: Inline[] = [
    ...d.notes.flatMap((n) => [{ text: `${n.number}. ` }, ...noteParagraphs(n.parts).flat()]),
    ...d.bibliography.flatMap((b) => (b.heading ? [{ text: b.text, bold: true }] : b.parts)),
    ...(d.bibliography.length ? [{ text: refTitle, bold: true }] : []),
    ...(entries.length ? [{ text: "Contents", bold: true }, { text: "0123456789. " }, ...entries.map((e) => ({ text: e.text }))] : []),
  ].map(inFont);
  const { segment, shapeError, font, embedUsed } = await loadFonts(
    pdf,
    family,
    injectedFontBytes,
    fontSource,
    [...bodyWithFont, { kind: "paragraph", runs: otherRuns }],
    verdict && !verdict.ok && verdict.refused ? verdict.family : undefined,
  );
  const styled = (r: Inline) => segment(inFont(r));
  const mapBlock = (b: Block, bold = false): Block => ({
    ...b,
    ...(apaHeading(b) ? { align: b.align ?? ((b.level ?? 1) === 1 ? "center" : "left") } : {}),
    runs: b.runs.flatMap((r) => segment({ ...r, bold: r.bold || bold })),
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
  const allRuns = [
    ...allBlocks(blocks).flatMap((b) => b.runs),
    ...otherRuns.flatMap((r) => segment(r)),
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
  const { wrap, measure, drawTextLine } = createText(s, size, width, font, shapeError);
  const { cellPad, blockLines } = createBlockLines(
    s,
    size,
    width,
    height,
    wrap,
    segment,
  );
  let lines: Flow[] = [];
  // The first line of each heading that the contents lists, and where the contents go: after the Chicago title page, or after the title line.
  const headLines: Line[] = [];
  let insertAt = 0;
  // The first line of the section where the body starts: front pages are the pages before it.
  let bodyHead: Line | undefined;
  // The breaks that are the export's own, or stand right beside one: after the title page, where the body starts and
  // before the notes. The page is new there already, so none of them makes a blank one (as in Typst's data).
  const firstBreak = blocks.findIndex((b) => b.kind === "pageBreak");
  const beside = (i: number) => i === d.blocks.length || (frontBlocks > 0 && i === frontBlocks) || (layout.titlePage && (i === firstBreak || i === firstBreak + 1));
  blocks.forEach((b, i) => {
    const made: Flow[] = b.kind === "pageBreak" && beside(i) ? ["new page"] : blockLines(b);
    if (frontBlocks > 0 && i === frontBlocks) lines.push("new page");
    // A section may open with a page break, which has no line of its own.
    if (frontBlocks > 0 && i >= frontBlocks) bodyHead ??= made.find((l): l is Line => typeof l !== "string");
    // A heading is where its first words are, not the space above it.
    if (entries.length && tocEntries([b]).length)
      headLines.push((made.find((l) => typeof l !== "string" && l.runs.length > 0) ?? made.at(-1)) as Line);
    lines.push(...made);
    if (b.kind === "pageBreak" && layout.titlePage && !insertAt) insertAt = lines.length;
    if (i === 0 && !layout.titlePage && d.titleLine) insertAt = lines.length;
  });
  if (d.bibliography.length) {
    // The list heading starts a new page; APA centres it, sets entries at the body line spacing (36 pt hanging
    // indent) and leaves no blank line between them; Chicago keeps single spacing and a 10 pt gap.
    const listHead = wrap(styled({ text: refTitle, bold: true })).map((l) => (apa ? { ...l, align: "center" } : l));
    if (entries.length) headLines.push(listHead[0]);
    lines.push("new page", ...listHead);
    for (const b of d.bibliography) {
      if (b.heading) {
        lines.push(
          ...wrap(styled({ text: b.text, bold: true })),
          ...(apa ? [] : [{ runs: [], height: 10, notes: [] }]),
        );
      } else {
        lines.push(
          ...wrap(
            b.parts.flatMap((p) => styled({ text: p.text, italic: p.italic })),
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
  const { noteHeight, drawNotes, expandLines } = createNotes(d.notes, wrap, styled, font, leftMargin, bottomMargin);
  // A note taller than a page is cut into pieces (MY52); the lines are expanded once, before every paginate call.
  // A line with such a note is copied, so the contents point and the heading lines are found again by their runs.
  const sameLine = (a: Line, b: Line) => a === b || a.runs === b.runs;
  const insertMark: Line = { runs: [], height: 0, notes: [] };
  if (entries.length) lines.splice(insertAt, 0, insertMark);
  lines = expandLines(lines, height);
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
      return !front && !page && layout.titlePageUnnumbered ? "" : numberOf(layout, page, front).text;
    };
    const place = (numbers: string[]) =>
      paginate(
        [
          ...lines.slice(0, insertAt),
          ...contentsLines(entries, numbers, size, wrap, measure, styled),
          "new page",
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
  onFacts?.({ frontPages });
  const sides = { top: topMargin, right: rightMargin, bottom: bottomMargin, left: leftMargin };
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
    // Header words with the number at the foot (or off) stand alone at the top; the number keeps its own place.
    const counted = { style: numbering.style, frontPages, total: pages.length };
    const band = pageHeaderBand(s, layout, index);
    const alone = !!band && !band.withNumber;
    const pageText = (alone ? pageNumberLabel : pageLabel)(s, layout, index, counted);
    const footerText = pageFooter(s, layout, index, numbering.footerText);
    if (footerText !== null)
      drawFooterText(page, footerText, s, paperWidth, sides, segment, font);
    const label = (text: string, settings: typeof s) =>
      drawPageLabel(page, text, settings, rich, paperWidth, paperHeight, sides, segment, font, font({ text: "", fontFamily: `${family}:regular:latin` }));
    if (pageText !== null) label(pageText, s);
    if (alone && band.text) label(band.text, { ...s, pageNumbers: false, pageNumberPosition: `top-${band.side}` });
  });
  return new Blob([new Uint8Array(await pdf.save())], {
    type: "application/pdf",
  });
}
