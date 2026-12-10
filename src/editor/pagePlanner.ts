// The page planner: pure arithmetic over measured units (card RP-1; moved out
// of pagination.ts, which re-exports every name it exported before). A unit is
// a `BlockBox`; today every unit is one top-level block.
import type { Boundary } from "./pagination";

/** A footnote referenced inside a unit, with the height its note needs. Not used yet. */
export type NoteRef = { id: string; height: number; line?: number };

/** A planned boundary: before block `pos`, or before its line `line`. */
export type PlannedBoundary = Omit<Boundary, "inline"> & { line?: number };

/** One top-level block as rendered, in unzoomed px from the surface top. */
export type BlockBox = {
  pos: number;
  top: number;
  height: number;
  mt: number;
  mb: number;
  /** A page spacer currently sits directly above this block. */
  spacer: boolean;
  pageBreak: boolean;
  heading: boolean;
  /**
   * For a paragraph, the tops of its line boxes from the block's top
   * (unzoomed px, first line 0), measured lazily: only a paragraph that
   * crosses a page end needs them.
   */
  lines?: () => number[];
  /** How deep the unit sits inside lists and quotes (0 = top level). Not used yet. */
  depth?: number;
  /** Footnotes referenced inside the unit, for per-page note space. Not used yet. */
  notes?: NoteRef[];
  /** A table row that repeats its header row at the top of the next page. Not used yet. */
  repeat?: { pos: number; height: number };
  /** The unit is a table row: draw its spacer as a row. Not used yet. */
  row?: { columns: number };
  /** The quote bars the unit sits in, measured. Not used yet. */
  bar?: { left: number; width: number; blockLeft?: number }[];
};
export type PageGeometry = {
  pageHeight: number;
  gap: number;
  margin: number;
  marginTop?: number;
  marginBottom?: number;
  reserve: number;
  /** Space kept below a page's last note; default 12. Not used yet. */
  notePadding?: number;
  /** Most space notes may take on one page; default half the text height. Not used yet. */
  noteCap?: number;
};

/** The optional drawing fields of a unit, copied onto its boundary only when set. */
const carried = (b: BlockBox) => ({
  ...(b.row && { row: b.row }),
  ...(b.repeat && { repeat: b.repeat }),
  ...(b.bar && { bar: b.bar }),
});

/**
 * Page boundaries for measured blocks (pure arithmetic). Coordinates are
 * relative to the writing surface: page p's text area starts at p * pitch.
 *
 * Rules, as Word lays out a page by default: a paragraph that does not fit the
 * space left on its page splits between lines when at least two lines stay on
 * each page (widow and orphan control), so a paragraph of three lines or fewer
 * moves whole; a paragraph taller than a page splits as often as it needs.
 * Any other block that does not fit moves whole to the next page. A heading
 * (or a run of headings) keeps with the block after it: it moves with that
 * block when the block moves whole. A page break starts a new page. The first
 * block on a page never moves, so a block taller than a page that cannot
 * split starts a page and runs across the gap. One pass, no retries.
 */
export function planPages(
  blocks: BlockBox[],
  { pageHeight, gap, margin, marginTop = margin, marginBottom = margin, reserve }: PageGeometry,
): {
  boundaries: PlannedBoundary[];
  pageCount: number;
  /** Per-page note space, ids of the notes on each page and whether any page overflowed: filled from card RP-14 on. */
  reserves?: number[];
  pageNotes?: string[][];
  overlong?: boolean;
} {
  if (!blocks.length || !(pageHeight > 0))
    return { boundaries: [], pageCount: 1 };
  const contentHeight = pageHeight - marginTop - marginBottom;
  const pitch = pageHeight + gap;
  const limitOf = (page: number) => page * pitch + contentHeight - reserve;
  const paperBottomOf = (page: number) => page * pitch + contentHeight + marginBottom;
  // ys[i] is block i's top in the paginated layout. Distances between
  // neighbours come from the rendered layout; across a current spacer the
  // natural (collapsed) margin replaces the spacer.
  const ys: number[] = [];
  // extra[i]: height of the spacers inside block i (a split paragraph).
  const extra: number[] = [];
  const bottomOf = (i: number) => ys[i] + blocks[i].height + extra[i];
  const boundaries: PlannedBoundary[] = [];
  let page = 0;
  let pageFirst = 0;
  const naturalTop = (i: number) => {
    const b = blocks[i];
    const p = blocks[i - 1];
    const between = b.spacer ? Math.max(p.mb, b.mt) : b.top - p.top - p.height;
    return bottomOf(i - 1) + between;
  };
  /** Starts a new page with block k; returns its top. */
  const startPage = (k: number) => {
    const prev = blocks[k - 1];
    const spacerTop = bottomOf(k - 1) + prev.mb;
    const ended = page;
    let target = (page + 1) * pitch;
    while (target - spacerTop - blocks[k].mt < 0) target += pitch;
    page = Math.round(target / pitch);
    boundaries.push({
      pos: blocks[k].pos,
      height: target - spacerTop - blocks[k].mt,
      split: Math.max(0, paperBottomOf(ended) - spacerTop),
      ...carried(blocks[k]),
    });
    pageFirst = k;
    return target;
  };
  /**
   * How many of block i's lines, from line `from`, stay on the current page:
   * at least two, and two must be left for the next page; at a page's start
   * any number that fits, even one (so the split always moves on).
   * 0 means none can stay.
   */
  const keepLines = (i: number, lines: number[], from: number, atStart: boolean) => {
    const n = lines.length;
    const lineBottom = (k: number) => (k + 1 < n ? lines[k + 1] : blocks[i].height);
    let fit = from;
    while (fit < n && ys[i] + extra[i] + lineBottom(fit) <= limitOf(page) + 0.5) fit++;
    if (fit >= n) return n - from;
    const keep = Math.min(fit, n - 2) - from;
    if (keep >= 2) return keep;
    return atStart ? Math.min(fit - from, Math.max(keep, 1)) : 0;
  };
  let forceNext = false;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    extra[i] = 0;
    let top = i === 0 ? b.top : naturalTop(i);
    ys[i] = top;
    if (i > 0 && i !== pageFirst) {
      const fits = top + b.height <= limitOf(page) + 0.5;
      const lines = !fits && !forceNext ? b.lines?.() : undefined;
      if (forceNext) top = startPage(i);
      else if (!fits && !(lines && keepLines(i, lines, 0, false) >= 2)) {
        // k = first of the headings directly above block i on this page.
        let k = i;
        while (k - 1 >= pageFirst && blocks[k - 1].heading) k--;
        if (k === i) top = startPage(i);
        else if (k > pageFirst) {
          // Move the heading run; block i follows it and is never moved
          // again (a unit taller than a page runs across the gap).
          const moved = startPage(k);
          const delta = moved - ys[k];
          for (let j = k; j < i; j++) ys[j] += delta;
          top = naturalTop(i);
        }
        // else: only headings stand above block i on this page; keeping them
        // together means block i runs across the page gap.
      }
    }
    forceNext = b.pageBreak;
    ys[i] = top;
    // A paragraph that still crosses its page's end splits between lines.
    let from = 0;
    while (b.lines && bottomOf(i) > limitOf(page) + 0.5) {
      const lines = b.lines();
      const keep = keepLines(i, lines, from, from > 0 || i === pageFirst);
      if (keep < 1 || from + keep >= lines.length) break;
      from += keep;
      const spacerTop = top + extra[i] + lines[from];
      const ended = page;
      let target = (page + 1) * pitch;
      while (target < spacerTop) target += pitch;
      page = Math.round(target / pitch);
      boundaries.push({
        pos: b.pos,
        line: from,
        height: target - spacerTop,
        split: Math.max(0, paperBottomOf(ended) - spacerTop),
        ...carried(b),
      });
      extra[i] += target - spacerTop;
    }
    page = Math.max(page, Math.floor(bottomOf(i) / pitch));
  }
  return { boundaries, pageCount: page + 1 };
}
