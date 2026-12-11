/** Small PDFs made in code for tests of the PDF tools (no binary files in the repository). */
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, StandardFonts } from "pdf-lib";

const PAGE_W = 612;
const PAGE_H = 792;

/** Each inner array is the lines of one page, drawn in Helvetica from the top down. */
export async function textPdf(pages: string[][]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) {
    const page = pdf.addPage([PAGE_W, PAGE_H]);
    lines.forEach((line, i) => page.drawText(line, { x: 72, y: PAGE_H - 72 - i * 18, size: 12, font }));
  }
  return pdf.save();
}

/** Pages with printed labels: each range has a style ("r" lower-case roman, "D" decimal), an optional first number and a page count. */
export async function labelledPdf(labels: { style: "r" | "D"; start?: number; pages: number }[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const nums = PDFArray.withContext(pdf.context);
  let at = 0;
  for (const range of labels) {
    const entry = PDFDict.withContext(pdf.context);
    entry.set(PDFName.of("S"), PDFName.of(range.style));
    if (range.start !== undefined) entry.set(PDFName.of("St"), PDFNumber.of(range.start));
    nums.push(PDFNumber.of(at));
    nums.push(entry);
    for (let i = 0; i < range.pages; i++) {
      pdf.addPage([PAGE_W, PAGE_H]).drawText(`Page ${at + i + 1} of the file`, { x: 72, y: PAGE_H - 72, size: 12, font });
    }
    at += range.pages;
  }
  const tree = PDFDict.withContext(pdf.context);
  tree.set(PDFName.of("Nums"), nums);
  pdf.catalog.set(PDFName.of("PageLabels"), tree);
  return pdf.save();
}

/** One page whose lines end in a hyphen: "The govern-", "ment of the colony was well-", "known to all." */
export function hyphenPdf(): Promise<Uint8Array> {
  return textPdf([["The govern-", "ment of the colony was well-", "known to all."]]);
}

/** One page of two columns drawn row by row, so a reader that follows the file's order mixes the columns. */
export function twoColumnRowByRowPdf(): Promise<Uint8Array> {
  return (async () => {
    const pdf = await PDFDocument.create({ updateMetadata: false });
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const page = pdf.addPage([PAGE_W, PAGE_H]);
    const left = ["LEFT COLUMN: the first thought of", "LEFT COLUMN: the argument goes on", "LEFT COLUMN: and ends here."];
    const right = ["RIGHT COLUMN: a second line of", "RIGHT COLUMN: another view begins", "RIGHT COLUMN: and stops there."];
    left.forEach((line, i) => {
      page.drawText(line, { x: 60, y: PAGE_H - 72 - i * 18, size: 10, font });
      page.drawText(right[i], { x: 320, y: PAGE_H - 72 - i * 18, size: 10, font });
    });
    return pdf.save();
  })();
}

/** A scan stand-in: pages with a drawn rectangle and no text. */
export async function emptyPagesPdf(pages: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  for (let i = 0; i < pages; i++) pdf.addPage([PAGE_W, PAGE_H]).drawRectangle({ x: 72, y: 72, width: 200, height: 100 });
  return pdf.save();
}

/** A PDF at least `bytes` long: one page plus a stream of random bytes that does not compress. */
export async function paddedPdf(bytes: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.addPage([PAGE_W, PAGE_H]);
  const filler = new Uint8Array(Math.max(0, bytes));
  for (let at = 0; at < filler.length; at += 65536) crypto.getRandomValues(filler.subarray(at, Math.min(filler.length, at + 65536)));
  const stream = pdf.context.stream(filler, { Type: PDFName.of("Padding") });
  pdf.catalog.set(PDFName.of("Padding"), pdf.context.register(stream));
  return pdf.save({ useObjectStreams: false });
}
