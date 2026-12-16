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

export type WindowOverflow = {
  protectedCount: number;
  visibleCount: number;
  unionCount: number;
  cap: number;
  overflow: boolean;
};

function viewportDistance(top: number, height: number, viewTop: number, viewBottom: number): number {
  const bottom = top + height;
  if (bottom <= viewTop) return viewTop - bottom;
  if (top >= viewBottom) return top - viewBottom;
  return 0;
}

function classify(input: SectionWindowInput) {
  const { ids, tops, heights, viewTop, viewHeight, caretId, keep, cap = LIVE_CAP } = input;
  const viewBottom = viewTop + viewHeight;

  const protectedIndices: number[] = [];
  const visibleIndices: number[] = [];
  const overscanIndices: { idx: number; dist: number }[] = [];
  const unionSet = new Set<number>();

  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const isProtected = (caretId !== null && id === caretId) || (keep?.has(id) ?? false);
    const top = tops[i] ?? 0;
    const height = heights[i] ?? 0;
    const isVisible = top + height > viewTop && top < viewBottom;

    if (isProtected) {
      protectedIndices.push(i);
      unionSet.add(i);
    }
    if (isVisible) {
      visibleIndices.push(i);
      unionSet.add(i);
    }
    if (!isProtected && !isVisible) {
      overscanIndices.push({ idx: i, dist: viewportDistance(top, height, viewTop, viewBottom) });
    }
  }

  return {
    cap: Math.max(0, cap),
    protectedIndices,
    visibleIndices,
    overscanIndices,
    unionCount: unionSet.size,
  };
}

/**
 * Reports whether the union of protected and intersecting visible sections exceeds `cap`.
 */
export function windowOverflow(input: SectionWindowInput): WindowOverflow {
  const c = classify(input);
  return {
    protectedCount: c.protectedIndices.length,
    visibleCount: c.visibleIndices.length,
    unionCount: c.unionCount,
    cap: c.cap,
    overflow: c.unionCount > c.cap,
  };
}

/**
 * Selects live section ids in document order, never exceeding `cap`:
 * 1) unique protected ids (`caretId` and `keep`),
 * 2) intersecting visible slots,
 * 3) overscan slots by distance from the viewport.
 */
export function liveSections(input: SectionWindowInput): string[] {
  const { ids } = input;
  const c = classify(input);
  const chosen = new Set<number>();

  for (const idx of c.protectedIndices) {
    if (chosen.size >= c.cap) break;
    chosen.add(idx);
  }
  for (const idx of c.visibleIndices) {
    if (chosen.size >= c.cap) break;
    chosen.add(idx);
  }
  if (chosen.size < c.cap) {
    c.overscanIndices.sort((a, b) => a.dist - b.dist || a.idx - b.idx);
    for (const item of c.overscanIndices) {
      if (chosen.size >= c.cap) break;
      chosen.add(item.idx);
    }
  }

  const out: string[] = [];
  for (let i = 0; i < ids.length; i++) {
    if (chosen.has(i)) out.push(ids[i]);
  }
  return out;
}
