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
  // A note taller than a page is cut into page-sized pieces. Each piece gets its own id above this
  // range, so the page-filling code in geometry.ts needs no change (see expandLines below).
  const pieceBase = 1_000_000;
  const pieces: { reference: number; from: number; to: number }[] = [];
  // One export calls createNotes once, so this cache lives exactly as long as that export.
  const laidOut = new Map<number, Line[]>();
  const fullLines = (referenceId: number) => {
    const cached = laidOut.get(referenceId);
    if (cached) return cached;
    const note = notes.find((item) => (item.referenceId ?? item.number) === referenceId);
    const lines = noteParagraphs(note?.parts ?? []).flatMap(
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
    laidOut.set(referenceId, lines);
    return lines;
  };
  const noteLines = (id: number) => {
    if (id < pieceBase) return fullLines(id);
    const piece = pieces[id - pieceBase];
    return fullLines(piece.reference).slice(piece.from, piece.to);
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
  // Lets a note taller than one page continue at the foot of the next pages. For the first line that
  // cites such a note, the note is replaced by pieces: the first piece (at least two lines) fills the
  // page with that line, and each later piece (at least two lines) rides on an empty zero-height line
  // placed right after it, which paginate moves to the next page where the piece comes first, ahead of
  // the body text. Notes that fit are left alone, so their output is byte-identical. A note of more than
  // three pages is left whole, so paginate still raises its "too long" error.
  const expandLines = (lines: (Line | "break")[], height: number) => {
    const seen = new Set<number>();
    const out: (Line | "break")[] = [];
    for (const line of lines) {
      if (line === "break" || !line.notes.length) {
        out.push(line);
        continue;
      }
      const carriers: Line[] = [];
      const ids: number[] = [];
      for (const n of new Set(line.notes)) {
        if (seen.has(n)) continue;
        const count = fullLines(n).length;
        const room = (spare: number) => Math.floor((spare - 20) / 12);
        // Piece 1 shares the page with the notes already kept on this line and the other notes it cites.
        const others = [...new Set(line.notes)].filter(
          (m) => m !== n && !seen.has(m) && !ids.includes(m) && line.height + noteHeight([m]) <= height,
        );
        const taken = [...ids, ...others];
        const first = Math.floor((height - line.height - noteHeight(taken) - (taken.length ? 4 : 20)) / 12);
        const rest = room(height);
        if (line.height + noteHeight([n]) <= height || rest < 4) {
          ids.push(n);
          continue;
        }
        // Fewer than two lines on the first piece would be an orphan: leave the note whole.
        if (first < 2) {
          ids.push(n);
          continue;
        }
        const sizes = [first];
        while (sizes.reduce((a, b) => a + b, 0) < count) sizes.push(rest);
        const over = sizes.reduce((a, b) => a + b, 0) - count;
        sizes[sizes.length - 1] -= over;
        if (sizes.at(-1)! < 2) {
          sizes[sizes.length - 1] += 1;
          sizes[sizes.length - 2] -= 1;
        }
        if (sizes.length > 3) {
          ids.push(n);
          continue;
        }
        seen.add(n);
        let from = 0;
        sizes.forEach((size, k) => {
          pieces.push({ reference: n, from, to: from + size });
          const id = pieceBase + pieces.length - 1;
          from += size;
          if (k === 0) ids.push(id);
          else carriers.push({ runs: [], height: 0, notes: [id] });
        });
      }
      out.push(ids.length === line.notes.length && !carriers.length ? line : { ...line, notes: ids }, ...carriers);
    }
    return out;
  };
  return { noteLines, noteHeight, drawNotes, expandLines };
}
