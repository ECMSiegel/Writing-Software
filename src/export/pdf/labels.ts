import type { PDFFont, PDFPage } from "pdf-lib";
import type { Inline } from "../document";
import { pageLabelPosition } from "../pageLabel";
import type { DocumentSettings } from "../../research/types";

// Draws the page number (and header text) in the page margin.
export function drawPageLabel(
  page: PDFPage,
  pageText: string,
  s: DocumentSettings,
  headerText: string,
  paperWidth: number,
  paperHeight: number,
  margin: number,
  segment: (r: Inline, useCustomFont?: boolean) => Inline[],
  font: (r: Inline) => PDFFont,
  embeddedFonts: Map<string, PDFFont>,
) {
  const position = pageLabelPosition(s);
  const room = paperWidth - 2 * margin;
  const y = position.startsWith("top") ? paperHeight - margin / 2 - 10 : margin / 2;
  const placeX = (labelWidth: number) =>
    position.endsWith("left")
      ? margin
      : position.endsWith("center")
        ? paperWidth / 2 - labelWidth / 2
        : paperWidth - margin - (headerText ? labelWidth : 10);
  const tail = s.pageNumbers ? " " + pageText.split(" ").pop() : "";
  let head = pageText.slice(0, pageText.length - tail.length);
  let label = pageText;
  const chunksOf = (text: string) => (headerText ? segment({ text }, false) : []);
  const widthOf = (text: string) =>
    headerText
      ? chunksOf(text).reduce((w, c) => w + font(c).widthOfTextAtSize(c.text, 10), 0)
      : embeddedFonts.values().next().value!.widthOfTextAtSize(text, 10);
  while (head.length > 1 && widthOf(label) > room) {
    head = head.slice(0, -1);
    label = head.trimEnd() + "..." + tail;
  }
  if (headerText) {
    let x = placeX(widthOf(label));
    for (const c of chunksOf(label)) {
      page.drawText(c.text, { x, y, size: 10, font: font(c) });
      x += font(c).widthOfTextAtSize(c.text, 10);
    }
  } else {
    const numberFont = embeddedFonts.values().next().value!;
    page.drawText(label, {
      x: placeX(numberFont.widthOfTextAtSize(label, 10)),
      y,
      size: 10,
      font: numberFont,
    });
  }
}
