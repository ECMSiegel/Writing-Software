/** Small pure helpers for the PDF viewer (zoom steps, fit width, which pages stay drawn, canvas scale). */

export const ZOOM_STEPS = [50, 75, 100, 125, 150, 200, 300];

/** The step above (direction 1) or below (-1) a percent, staying at the end of the list. */
export function nextZoom(percent: number, direction: 1 | -1): number {
  if (direction === 1) return ZOOM_STEPS.find((step) => step > percent) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
  return [...ZOOM_STEPS].reverse().find((step) => step < percent) ?? ZOOM_STEPS[0];
}

/** A PDF page is `pageWidthPt` points wide; one point is 96/72 CSS pixels at 100 percent. */
export function fitPercent(containerWidth: number, pageWidthPt: number): number {
  const percent = Math.floor((containerWidth / ((pageWidthPt * 96) / 72)) * 100);
  return Math.min(300, Math.max(50, percent));
}

/** The scale PDF.js wants for a zoom percent. */
export function scaleFor(percent: number): number {
  return ((percent / 100) * 96) / 72;
}

/** The page indexes that stay drawn: three either side of the one nearest the top, clipped to the document. */
export function livePages(nearest: number, pageCount: number): number[] {
  const out: number[] = [];
  for (let i = Math.max(0, nearest - 3); i <= Math.min(pageCount - 1, nearest + 3); i++) out.push(i);
  return out;
}

const MAX_CANVAS_PIXELS = 16_000_000;

/** Canvas pixels per CSS pixel: the screen's ratio capped at 2, lowered so the canvas stays under 16 million pixels. */
export function drawScale(viewportWidth: number, viewportHeight: number, devicePixelRatio: number): number {
  const wanted = Math.min(devicePixelRatio > 0 ? devicePixelRatio : 1, 2);
  const area = viewportWidth * viewportHeight;
  if (area <= 0) return wanted;
  return Math.min(wanted, Math.sqrt(MAX_CANVAS_PIXELS / area));
}
