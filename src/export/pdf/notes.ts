import type { PDFFont, PDFPage } from "pdf-lib";
import type { Inline } from "../document";
import type { Line } from "./geometry";

// A footnote's text may hold blank-line paragraph breaks (the model, Markdown and plain
// text keep them). Split into paragraphs on blank lines; a single newline is a soft wrap
// and becomes a space. Text without any newline is returned untouched, as one paragraph.
export function noteParagraphs(parts: Inline[]): Inline[][] {
  if (!parts.some((p) => /[\r\n]/.test(p.text))) return [parts];
  const paragraphs: Inline[][] = [[]];
  for (const part of parts) {
    const pieces = part.text
      .replace(/\r\n?/g, "\n")
      .split(/(?:[ \t]*\n){2,}[ \t]*/);
    pieces.forEach((piece, i) => {
      if (i > 0) paragraphs.push([]);
      const current = paragraphs.at(-1)!;
      let text = piece.replace(/[ \t]*\n[ \t]*/g, " ");
      if (!current.length) text = text.trimStart();
      if (text) current.push({ ...part, text });
    });
  }
  const kept = paragraphs.filter((p) => p.some((r) => r.text.trim()));
  return kept.length ? kept : [[]];
}

// Footnote layout at the foot of a page.
export function createNotes(
  notes: { number: number; referenceId?: number; parts: Inline[] }[],
  wrap: (runs: Inline[], lineSize?: number, lineSpacing?: number, firstIndent?: number) => Line[],
  segment: (r: Inline, useCustomFont?: boolean) => Inline[],
  font: (r: Inline) => PDFFont,
  leftMargin: number,
  bottomMargin: number,
) {
  const noteLines = (referenceId: number) => {
    const note = notes.find((item) => (item.referenceId ?? item.number) === referenceId);
    return noteParagraphs(note?.parts ?? []).flatMap(
      (para, index) =>
        wrap(
          [
            ...(index === 0 ? segment({ text: `${note?.number ?? referenceId}. ` }) : []),
            ...para.flatMap((run) => segment(run, false)),
          ],
          10,
          1.2,
          index === 0 ? 0 : 12,
        ),
    );
  };
  const noteHeight = (ids: number[]) =>
    ids.reduce(
      (sum, n) => sum + noteLines(n).length * 12 + 4,
      ids.length ? 16 : 0,
    );
  const drawNotes = (page: PDFPage, ids: number[]) => {
      if (ids.length) {
        let ny = bottomMargin + noteHeight(ids) - 14;
        page.drawLine({
          start: { x: leftMargin, y: ny + 12 },
          end: { x: leftMargin + 100, y: ny + 12 },
          thickness: 0.5,
        });
        for (const n of ids) {
          for (const line of noteLines(n)) {
            let nx = leftMargin + (line.indent ?? 0);
            for (const r of line.runs) {
              page.drawText(r.text, { x: nx, y: ny, size: 10, font: font(r) });
              nx += font(r).widthOfTextAtSize(r.text, 10);
            }
            ny -= 12;
          }
          ny -= 4;
        }
      }
  };
  return { noteLines, noteHeight, drawNotes };
}
