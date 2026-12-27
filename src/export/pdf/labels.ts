import type { PDFFont, PDFPage } from "pdf-lib";
import type { Inline } from "../document";
import { pageLabelPosition } from "../pageLabel";
import type { DocumentSettings } from "../../research/types";

// Draws the page number (and header text) in the page margin.
export function drawPageLabel(
  page: PDFPage,
  pageText: string,
  s: DocumentSettings,
  rich: boolean,
  paperWidth: number,
  paperHeight: number,
  margins: { top: number; right: number; bottom: number; left: number },
  segment: (r: Inline, useCustomFont?: boolean) => Inline[],
  font: (r: Inline) => PDFFont,
  // The bundled regular face, for a number that stands alone. A chosen font is the body's, not the margin's.
  numberFont: PDFFont,
) {
  const position = pageLabelPosition(s);
  const room = paperWidth - margins.left - margins.right;
  const y = position.startsWith("top")
    ? paperHeight - margins.top / 2 - 10
    : margins.bottom / 2;
  const placeX = (labelWidth: number) =>
    position.endsWith("left")
      ? margins.left
      : position.endsWith("center")
        ? paperWidth / 2 - labelWidth / 2
        : paperWidth - margins.right - (rich ? labelWidth : 10);
  // The number phrase ("12" or "page 3 of 12") is kept whole when a long header text is cut short.
  const tail = s.pageNumbers ? " " + (pageText.match(/(page \S+ of \S+|\S+)$/)?.[0] ?? "") : "";
  let head = pageText.slice(0, pageText.length - tail.length);
  let label = pageText;
  const chunksOf = (text: string) =>
    rich ? segment({ text }, false) : [];
  const widthOf = (text: string) =>
    rich
      ? chunksOf(text).reduce(
          (w, c) => w + font(c).widthOfTextAtSize(c.text, 10),
          0,
        )
      : numberFont.widthOfTextAtSize(text, 10);
  while (head.length > 1 && widthOf(label) > room) {
    head = head.slice(0, -1);
    label = head.trimEnd() + "..." + tail;
  }
  if (rich) {
    let x = placeX(widthOf(label));
    for (const c of chunksOf(label)) {
      page.drawText(c.text, { x, y, size: 10, font: font(c) });
      x += font(c).widthOfTextAtSize(c.text, 10);
    }
  } else {
    page.drawText(label, {
      x: placeX(numberFont.widthOfTextAtSize(label, 10)),
      y,
      size: 10,
      font: numberFont,
    });
  }
}

// Footer text (the "Page footer text" setting): bottom margin, left-aligned, or right-aligned when the number sits bottom-left.
export function drawFooterText(
  page: PDFPage,
  text: string,
  s: DocumentSettings,
  paperWidth: number,
  margins: { top: number; right: number; bottom: number; left: number },
  segment: (r: Inline, useCustomFont?: boolean) => Inline[],
  font: (r: Inline) => PDFFont,
) {
  const position = pageLabelPosition(s);
  const numberBelow = s.pageNumbers && position.startsWith("bottom");
  const room = (paperWidth - margins.left - margins.right) * (numberBelow ? 0.4 : 1);
  const chunks = (t: string) => segment({ text: t }, false);
  const widthOf = (t: string) => chunks(t).reduce((w, c) => w + font(c).widthOfTextAtSize(c.text, 10), 0);
  let head = text;
  let label = text;
  while (head.length > 1 && widthOf(label) > room) {
    head = head.slice(0, -1);
    label = head.trimEnd() + "...";
  }
  const rightSide = numberBelow && position.endsWith("left");
  let x = rightSide ? paperWidth - margins.right - widthOf(label) : margins.left;
  for (const c of chunks(label)) {
    page.drawText(c.text, { x, y: margins.bottom / 2, size: 10, font: font(c) });
    x += font(c).widthOfTextAtSize(c.text, 10);
  }
}
