/**
 * The page under the vertical middle of the view (W8). `offset` is how far the view's top sits below the first
 * sheet's top and `pitch` is one sheet plus its gap, both in drawn px; a point in the gap counts as the page above.
 */
export function pageAtMiddle(offset: number, viewHeight: number, pitch: number, total: number): number {
  const page = Math.floor((offset + viewHeight / 2) / pitch) + 1;
  return Math.min(Math.max(page, 1), Math.max(total, 1));
}
