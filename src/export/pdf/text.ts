import { rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Block, Inline } from "../document";
import type { DocumentSettings } from "../../research/types";
import type { Line } from "./geometry";

// Measuring, wrapping and drawing text lines.
export function createText(
  s: DocumentSettings,
  size: number,
  width: number,
  font: (r: Inline) => PDFFont,
  shapeError: () => Error,
) {
  const runSize = (r: Inline) =>
    r.superscript ? (r.fontSize ?? size) * 0.7 : (r.fontSize ?? size);
  const measure = (r: Inline) => {
    try {
      return font(r).widthOfTextAtSize(r.text, runSize(r));
    } catch {
      throw shapeError();
    }
  };
  const marker = (block: Block) =>
    block.list?.kind === "bullet"
      ? "• "
      : block.list?.kind === "ordered"
        ? `${block.list.number ?? 1}. `
        : "";
  function wrap(
    runs: Inline[],
    lineSize = size,
    lineSpacing = s.lineSpacing,
    firstIndent = 0,
    hanging = false,
    leftIndent = 0,
    rightIndent = 0,
  ): Line[] {
    const result: Line[] = [];
    const indent = () =>
      leftIndent +
      (hanging ? (result.length ? 36 : 0) : result.length ? 0 : firstIndent);
    let line: Inline[] = [],
      w = 0;
    const push = () => {
      result.push({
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
        push();
        continue;
      }
      for (const token of r.text.split(/(\s+)/)) {
        if (!token) continue;
        if (token.includes("\n")) {
          push();
          continue;
        }
        const item = { ...r, text: token };
        const n = (measure(item) * lineSize) / size;
        if (n > width - indent() - rightIndent && !token.trim()) continue;
        if (w + n > width - indent() - rightIndent && line.length) push();
        if (!line.length && !token.trim()) continue;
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
    if (line.length || !result.length) push();
    return result;
  }
  const drawTextLine = (
    page: PDFPage,
    line: Line,
    baseX: number,
    y: number,
    available: number,
  ) => {
    const lineWidth = line.runs.reduce((w, r) => w + measure(r), 0);
    let x =
      baseX +
      (line.indent ?? 0) +
      (line.align === "center"
        ? (available - lineWidth) / 2
        : line.align === "right"
          ? available - lineWidth
          : 0);
    for (const r of line.runs) {
      const fs = runSize(r);
      page.drawText(r.text, {
        x,
        y: y + (r.superscript ? 4 : 0),
        size: fs,
        font: font(r),
        color: rgb(0, 0, 0),
      });
      const w = measure(r);
      if (r.underline || r.strike)
        page.drawLine({
          start: { x, y: y + (r.strike ? size * 0.32 : -2) },
          end: { x: x + w, y: y + (r.strike ? size * 0.32 : -2) },
          thickness: 0.5,
        });
      x += w;
    }
  };
  return { runSize, measure, marker, wrap, drawTextLine };
}
