// The page planner: pure arithmetic over measured units (card RP-1; moved out
// of pagination.ts, which re-exports every name it exported before). A unit is
// a `BlockBox`; today every unit is one top-level block.
import type { Boundary } from "./pagination";

/** A footnote referenced inside a unit, with the height its note needs; `line` is the line of the unit it is on. */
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
  /** Footnotes referenced inside the unit, for per-page note space (card RP-14). */
  notes?: NoteRef[];
  /** A table row below a header row: when it starts a page, a copy of the header (`pos` of its first row, `height` of all header rows) is drawn first and the row starts that far lower (card RP-11). */
  repeat?: { pos: number; height: number };
  /** The unit is a table row: draw its spacer as a row. Not used yet. */
  row?: { columns: number };
  /** The unit ends a table: the part of `mb` that lies inside the table's box, where no margin merges with it. */
  boxed?: number;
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
  /** Space kept below a page's last note; default 12. */
  notePadding?: number;
  /** Most space notes may take on one page; default half the text height. */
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
  {
    pageHeight,
    gap,
    margin,
    marginTop = margin,
    marginBottom = margin,
    reserve,
    notePadding = 12,
    noteCap,
  }: PageGeometry,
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
  const cap = noteCap ?? contentHeight / 2;
  const anyNotes = blocks.some((b) => b.notes?.length);
  /** Heights of the notes placed on each page so far. */
  const used: number[] = [];
  const usedOn = (p: number) => used[p] ?? 0;
  const needOf = (n: number) => (n > 0 ? n + notePadding : 0);
  /** Where the page's text ends once `n` px of notes (and their padding) sit under it. */
  const limitWith = (page: number, n: number) =>
    page * pitch + contentHeight - reserve - Math.min(cap, needOf(n));
  /** Notes of unit `i` on its lines `from` up to (not including) `to`. A unit without lines has all its notes on its line 0. */
  const notesIn = (i: number, from: number, to = Infinity) => {
    let sum = 0;
    for (const n of blocks[i].notes ?? []) {
      // Only a part of the unit asks which line a note is on; a whole unit does not.
      const line = from <= 0 && to === Infinity ? 0 : blocks[i].lines ? (n.line ?? 0) : 0;
      if (line >= from && line < to) sum += n.height > 0 ? n.height : 0;
    }
    return sum;
  };
  /** Which page each segment of a unit (a whole unit, or a run of lines) landed on, for `pageNotes`. */
  const segments: { from: number; page: number }[][] = [];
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
    // A table's box keeps its gap to itself; only what lies outside it (a quote's or list's own space) merges with the next block's.
    const boxed = p.boxed ?? 0;
    const between = b.spacer ? boxed + Math.max(p.mb - boxed, b.mt) : b.top - p.top - p.height;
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
    // A table row that repeats its header: the copy stands between the spacer and the row (card RP-11).
    return target + (blocks[k].repeat?.height ?? 0);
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
    // Line `fit` stays when it ends above the page's notes (those of the lines
    // kept with it included) and, off the page's start, the notes fit under the cap.
    const stays = (k: number) => {
      const notes = usedOn(page) + notesIn(i, from, k + 1);
      return (
        ys[i] + extra[i] + lineBottom(k) <= limitWith(page, notes) + 0.5 &&
        (atStart || needOf(notes) <= cap)
      );
    };
    while (fit < n && stays(fit)) fit++;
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
      const own = usedOn(page) + notesIn(i, 0);
      const fits = top + b.height <= limitWith(page, own) + 0.5 && needOf(own) <= cap;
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
          const before = page;
          const moved = startPage(k);
          const delta = moved - ys[k];
          for (let j = k; j < i; j++) {
            ys[j] += delta;
            // The headings' notes go with them.
            const h = notesIn(j, 0);
            used[before] = usedOn(before) - h;
            used[page] = usedOn(page) + h;
            segments[j] = [{ from: 0, page }];
          }
          top = naturalTop(i);
        }
        // else: only headings stand above block i on this page; keeping them
        // together means block i runs across the page gap.
      }
    }
    forceNext = b.pageBreak;
    ys[i] = top;
    segments[i] = [{ from: 0, page }];
    // A paragraph that still crosses its page's end splits between lines.
    let from = 0;
    while (b.lines) {
      const atStart = from > 0 || i === pageFirst;
      const notes = usedOn(page) + notesIn(i, from);
      if (bottomOf(i) <= limitWith(page, notes) + 0.5 && (atStart || needOf(notes) <= cap)) break;
      const lines = b.lines();
      const keep = keepLines(i, lines, from, atStart);
      if (keep < 1 || from + keep >= lines.length) break;
      used[page] = usedOn(page) + notesIn(i, from, from + keep);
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
      segments[i].push({ from, page });
    }
    // What is left of the unit (all of it, unless it was split) stands on the page it ended on.
    used[page] = usedOn(page) + notesIn(i, from);
    page = Math.max(page, Math.floor(bottomOf(i) / pitch));
  }
  const pageCount = page + 1;
  if (!anyNotes) return { boundaries, pageCount };
  const reserves: number[] = Array.from({ length: pageCount }, (_, p) =>
    usedOn(p) > 0 ? Math.min(cap, needOf(usedOn(p))) : 0,
  );
  const pageNotes: string[][] = Array.from({ length: pageCount }, () => []);
  blocks.forEach((b, i) => {
    for (const n of b.notes ?? []) {
      const line = b.lines && segments[i].length > 1 ? (n.line ?? 0) : 0;
      const seg = [...segments[i]].reverse().find((s) => s.from <= line) ?? segments[i][0];
      pageNotes[Math.min(seg.page, pageCount - 1)].push(n.id);
    }
  });
  const overlong = reserves.some((_, p) => usedOn(p) > 0 && needOf(usedOn(p)) > cap);
  return { boundaries, pageCount, reserves, pageNotes, overlong };
}
