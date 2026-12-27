export const LIVE_CAP = 24;

export type SectionWindowInput = {
  ids: string[];
  tops: number[];
  heights: number[];
  viewTop: number;
  viewHeight: number;
  caretId: string | null;
  keep?: ReadonlySet<string>;
  cap?: number;
};

function viewportDistance(top: number, height: number, viewTop: number, viewBottom: number): number {
  const bottom = top + height;
  if (bottom <= viewTop) return viewTop - bottom;
  if (top >= viewBottom) return top - viewBottom;
  return 0;
}

/**
 * Selects live section ids in document order (owner, 2026-12-16: "Yes, keep them live"):
 * 1) every protected id (`caretId` and `keep`) and every slot at least partly in view, however many;
 * 2) only while that is fewer than `cap`, overscan slots by distance from the viewport, up to `cap`.
 * So the set passes `cap` only by sections on screen or protected, and falls back to `cap` as they leave.
 */
export function liveSections(input: SectionWindowInput): string[] {
  const { ids, tops, heights, viewTop, viewHeight, caretId, keep, cap = LIVE_CAP } = input;
  const viewBottom = viewTop + viewHeight;
  const chosen = new Set<number>();
  const overscan: { idx: number; dist: number }[] = [];
  ids.forEach((id, i) => {
    const top = tops[i] ?? 0;
    const height = heights[i] ?? 0;
    if (id === caretId || keep?.has(id) || (top + height > viewTop && top < viewBottom)) chosen.add(i);
    else overscan.push({ idx: i, dist: viewportDistance(top, height, viewTop, viewBottom) });
  });
  overscan.sort((a, b) => a.dist - b.dist || a.idx - b.idx);
  for (const item of overscan.slice(0, Math.max(0, cap - chosen.size))) chosen.add(item.idx);
  return ids.filter((_, i) => chosen.has(i));
}
