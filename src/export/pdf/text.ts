import { rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Inline } from "../document";
import type { DocumentSettings } from "../../research/types";
import type { Line } from "./geometry";

// A wrapped line also says whether it ends its paragraph (or a forced break) and how much room it had,
// which a justified paragraph needs; table code copies lines with a spread, so both survive.
type WrappedLine = Line & { last?: boolean; room?: number };

const hexRgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

export type Wrap = ReturnType<typeof createText>["wrap"];

// Measuring, wrapping and drawing text lines.
export function createText(
  s: DocumentSettings,
  size: number,
  width: number,
  font: (r: Inline) => PDFFont,
  shapeError: () => Error,
) {
  const runSize = (r: Inline) => (r.fontSize ?? size) * (r.superscript || r.subscript ? 0.7 : 1);
  const measure = (r: Inline) => {
    try {
      return font(r).widthOfTextAtSize(r.text, runSize(r));
    } catch {
      throw shapeError();
    }
  };
  function wrap(
    runs: Inline[],
    lineSize = size,
    lineSpacing = s.lineSpacing,
    firstIndent = 0,
    hanging = false,
    leftIndent = 0,
    rightIndent = 0,
  ): WrappedLine[] {
    const result: WrappedLine[] = [];
    const indent = () =>
      leftIndent +
      (hanging ? (result.length ? 36 : 0) : result.length ? 0 : firstIndent);
    let line: Inline[] = [],
      w = 0,
      // The line before was ended here for want of room, so the blank it broke at is not drawn. The blanks a line of
      // the writer's begins with are.
      broke = false;
    const push = (last = false) => {
      broke = !last;
      result.push({
        last,
        room: width - indent() - rightIndent,
        runs: line,
        height:
          Math.max(lineSize, ...line.map((r) => r.fontSize ?? lineSize)) *
          lineSpacing,
        notes: line.flatMap((r) => (r.footnote ? [r.footnote] : [])),
        indent: indent(),
      });
      line = [];
      w = 0;
    };
    for (const r of runs) {
      if (r.lineBreak) {
        push(true);
        continue;
      }
      for (const token of r.text.split(/(\s+)/)) {
        if (!token) continue;
        if (token.includes("\n")) {
          // Text with its own line ends (a code block): each one ends a line, so two in a row leave a
          // blank line, and the spaces after the last one are the next line's indent.
          for (let i = token.split("\n").length - 1; i > 0; i--) push(true);
          const lead = { ...r, text: token.slice(token.lastIndexOf("\n") + 1) };
          if (lead.text) {
            line.push(lead);
            w += (measure(lead) * lineSize) / size;
          }
          continue;
        }
        const item = { ...r, text: token };
        const n = (measure(item) * lineSize) / size;
        if (n > width - indent() - rightIndent && !token.trim()) continue;
        if (w + n > width - indent() - rightIndent && line.length) push();
        if (broke && !line.length && !token.trim()) continue;
        if (n > width - indent() - rightIndent) {
          // Split oversized tokens by Unicode code point so URLs/long words do not vanish.
          let part = "";
          for (const character of token) {
            const candidate = { ...item, text: part + character };
            const candidateWidth = (measure(candidate) * lineSize) / size;
            if (part && w + candidateWidth > width - indent() - rightIndent) {
              line.push({ ...item, text: part });
              push();
              part = character;
            } else part += character;
          }
          if (part) {
            line.push({ ...item, text: part });
            w += (measure({ ...item, text: part }) * lineSize) / size;
            push();
          }
        } else {
          line.push(item);
          w += n;
        }
      }
    }
    if (line.length || !result.length) push(true);
    else result[result.length - 1].last = true;
    return result;
  }
  const drawTextLine = (
    page: PDFPage,
    line: WrappedLine,
    baseX: number,
    y: number,
    available: number,
  ) => {
    // A line taller than the text stands lower in its own room, as on the page (half the extra room, and a third
    // of the extra letters); at the text's place its letters would run into the line above.
    const tall = Math.max(size, ...line.runs.map((r) => (r.text.trim() && r.fontSize) || size));
    y -= ((tall - size) * (line.height / tall + 0.67)) / 2;
    const lineWidth = line.runs.reduce((w, r) => w + measure(r), 0);
    // Justify: spread the spare room over the gaps between words. A paragraph's last line,
    // a line cut by a break, and a line with no gap stay as they are.
    const isGap = (r: Inline) => !r.text.trim() && !r.lineBreak;
    let end = line.runs.length;
    while (end > 0 && isGap(line.runs[end - 1])) end--;
    const start = Math.max(0, line.runs.findIndex((r) => !isGap(r)));
    const gaps = line.runs.slice(start, end).filter(isGap).length;
    const trimmed = line.runs.slice(0, end).reduce((w, r) => w + measure(r), 0);
    // The width between the paragraph's indents: what alignment and justifying share out.
    const room = line.room ?? available - (line.indent ?? 0);
    const extra =
      line.align === "justify" && !line.last && gaps > 0
        ? Math.max(0, room - trimmed) / gaps
        : 0;
    let x =
      baseX +
      (line.indent ?? 0) +
      (line.align === "center"
        ? (room - lineWidth) / 2
        : line.align === "right"
          ? room - lineWidth
          : 0);
    line.runs.forEach((r, i) => {
      const fs = runSize(r);
      // Raised and lowered words leave the line by a share of the size they stand in.
      const at = y + (r.fontSize ?? size) * (r.superscript ? 0.33 : r.subscript ? -0.2 : 0);
      const w = measure(r) + (extra && i > start && i < end && isGap(r) ? extra : 0);
      if (r.highlight)
        page.drawRectangle({
          x,
          y: at - fs * 0.25,
          width: w,
          height: fs * 1.2,
          color: hexRgb(r.highlight),
        });
      page.drawText(r.text, {
        x,
        y: at,
        size: fs,
        font: font(r),
        color: r.color ? hexRgb(r.color) : rgb(0, 0, 0),
      });
      // The underline stays under the line; the strike goes through the word where it stands.
      for (const ly of [r.underline && y - 2, r.strike && at + fs * 0.32])
        if (typeof ly === "number") page.drawLine({ start: { x, y: ly }, end: { x: x + w, y: ly }, thickness: 0.5 });
      x += w;
    });
  };
  return { measure, wrap, drawTextLine };
}
