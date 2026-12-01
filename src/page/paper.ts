import type { PaperId } from "../editor/formatting";

export type PaperSize = { label: string; widthIn: number; heightIn: number };

const MM = 1 / 25.4;

// Letter and A4 give the same points and pixels the app used before this list existed.
export const PAPERS: Record<PaperId, PaperSize> = {
  letter: { label: "Letter", widthIn: 8.5, heightIn: 11 },
  a4: { label: "A4", widthIn: 210 * MM, heightIn: 297 * MM },
  legal: { label: "Legal", widthIn: 8.5, heightIn: 14 },
  a5: { label: "A5", widthIn: 148 * MM, heightIn: 210 * MM },
  b5: { label: "B5", widthIn: 176 * MM, heightIn: 250 * MM },
  executive: { label: "Executive", widthIn: 7.25, heightIn: 10.5 },
};

const sizeOf = (id: PaperId | undefined) => (id && PAPERS[id]) || PAPERS.letter;

/** Page size in points (72 per inch), to two decimals. */
export function paperPt(id?: PaperId) {
  const p = sizeOf(id);
  const pt = (inches: number) => Math.round(inches * 72 * 100) / 100;
  return { width: pt(p.widthIn), height: pt(p.heightIn) };
}

/** Page size in CSS pixels (96 per inch), to one decimal. */
export function paperPx(id?: PaperId) {
  const p = sizeOf(id);
  const px = (inches: number) => Math.round(inches * 96 * 10) / 10;
  return { width: px(p.widthIn), height: px(p.heightIn) };
}
