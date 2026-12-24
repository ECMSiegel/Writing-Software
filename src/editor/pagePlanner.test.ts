import { describe, expect, it } from "vitest";
import { planPages, type BlockBox, type NoteRef } from "./pagePlanner";
import { sameBoundaries, type Boundary } from "./pagination";

// Letter page at 100%: 1056 px tall, 96 px margins, 32 px gap (text 864 px tall).
const geometry = { pageHeight: 1056, gap: 32, margin: 96, reserve: 0 };
const pitch = 1088;
const content = 864;
const lh = 24;

type Spec = { h?: number; lines?: number; notes?: NoteRef[] };
/** Lays blocks out continuously (no spacers) with 16 px collapsed margins. */
function blocks(specs: Spec[]): BlockBox[] {
  let y = 16;
  return specs.map((spec, i) => {
    const h = spec.lines ? spec.lines * lh : spec.h!;
    const box: BlockBox = {
      pos: i * 10,
      top: y,
      height: h,
      mt: 16,
      mb: 16,
      spacer: false,
      pageBreak: false,
      heading: false,
      lines: spec.lines
        ? () => Array.from({ length: spec.lines! }, (_, k) => k * lh)
        : undefined,
      ...(spec.notes && { notes: spec.notes }),
    };
    y += h + 16;
    return box;
  });
}
const note = (id: string, height: number, line?: number): NoteRef => ({ id, height, ...(line !== undefined && { line }) });
/** Where the plan starts each block's page: the boundary positions. */
const breaks = (plan: ReturnType<typeof planPages>) => plan.boundaries.map((b) => [b.pos, b.line]);

describe("planPages with footnotes", () => {
  it("(a) without notes the plan is the old plan and has no per-page fields", () => {
    const all = blocks([{ h: 500 }, { h: 400 }, { lines: 20 }]);
    const plan = planPages(all, geometry);
    expect(Object.keys(plan).sort()).toEqual(["boundaries", "pageCount"]);
    // Empty note lists count as no notes.
    const empty = planPages(blocks([{ h: 500, notes: [] }, { h: 400 }, { lines: 20 }]), geometry);
    expect(Object.keys(empty).sort()).toEqual(["boundaries", "pageCount"]);
    expect(empty).toEqual(plan);
  });

  it("(b) a note lowers the page's limit: a unit that would fit moves on, with its own notes", () => {
    // B ends at 832: it fits under a 32 px reserve (its own 20 px note), not under A's note as well.
    const alone = planPages(blocks([{ h: 100 }, { h: 700, notes: [note("b", 20)] }]), geometry);
    expect(alone.boundaries).toEqual([]);
    expect(alone.reserves).toEqual([32]);

    const plan = planPages(
      blocks([{ h: 100, notes: [note("a", 60)] }, { h: 700, notes: [note("b", 20)] }, { h: 40, notes: [note("c", 40)] }]),
      geometry,
    );
    expect(breaks(plan)).toEqual([[10, undefined]]);
    expect(plan.pageCount).toBe(2);
    expect(plan.reserves).toEqual([72, 20 + 40 + 12]);
    expect(plan.pageNotes).toEqual([["a"], ["b", "c"]]);
    expect(plan.overlong).toBe(false);
  });

  it("(c) a page without notes keeps its whole text height", () => {
    const plan = planPages(blocks([{ h: 100 }, { h: 100, notes: [note("x", 50)] }, { h: 640 }, { h: 100 }]), geometry);
    // Page 1: x's reserve is 62, the 640 block ends at 16+100+16+100+16+640 = 888 > 864-62, so it moves.
    expect(plan.reserves).toEqual([62, 0]);
    expect(plan.pageNotes).toEqual([["x"], []]);
    const none = planPages(blocks([{ h: 800 }, { h: 100 }, { h: 500, notes: [note("y", 30)] }]), geometry);
    // Page 1 holds no note and runs to the bottom of the text; page 2 holds y.
    expect(none.reserves![0]).toBe(0);
    expect(none.pageNotes).toEqual([[], ["y"]]);
  });

  it("(d) a paragraph splits above its note; the line with the note goes with its lines", () => {
    const first = blocks([{ h: 560 }, { lines: 10, notes: [note("n", 60, 9)] }]);
    // Whole paragraph: top 592, bottom 832, line 9 carries the note: the reserve 72 puts the limit at 792.
    const plan = planPages(first, geometry);
    expect(breaks(plan)).toEqual([[10, 8]]);
    expect(plan.pageNotes).toEqual([[], ["n"]]);
    expect(plan.reserves).toEqual([0, 72]);

    // The note on line 1 stays with the two lines that stay... and takes room on page 1.
    const early = planPages(blocks([{ h: 560 }, { lines: 10, notes: [note("m", 60, 1)] }]), geometry);
    expect(breaks(early)).toEqual([[10, 8]]);
    expect(early.pageNotes).toEqual([["m"], []]);
    expect(early.reserves).toEqual([72, 0]);

    // A note on line 8 would fit lines 0 to 7 plus itself on page 1 only if line 8 ends above 792: it does not.
    const mid = planPages(blocks([{ h: 560 }, { lines: 10, notes: [note("k", 60, 8)] }]), geometry);
    expect(breaks(mid)).toEqual([[10, 8]]);
    expect(mid.pageNotes).toEqual([[], ["k"]]);

    // Without the note the paragraph is whole.
    expect(planPages(blocks([{ h: 560 }, { lines: 10 }]), geometry).boundaries).toEqual([]);
  });

  it("(d) two lines stay and two go when the note forces the split", () => {
    // 12 lines from 16+560+16 = 592: lines end at 616, 640 ... ; limit with a 72 px reserve is 792.
    const plan = planPages(blocks([{ h: 560 }, { lines: 12, notes: [note("n", 60, 0)] }]), geometry);
    const split = plan.boundaries.find((b) => b.line !== undefined)!;
    expect(split.line).toBeGreaterThanOrEqual(2);
    expect(12 - split.line!).toBeGreaterThanOrEqual(2);
  });

  it("(e) notes taller than the cap on the first unit of a page: overlong, and the plan ends", () => {
    const plan = planPages(blocks([{ h: 200, notes: [note("big", 600)] }, { h: 100 }]), geometry);
    expect(plan.overlong).toBe(true);
    expect(plan.reserves![0]).toBe(content / 2);
    expect(plan.pageNotes![0]).toEqual(["big"]);
    // Several pages of it still end.
    const many = planPages(
      blocks(Array.from({ length: 6 }, (_, i) => ({ h: 300, notes: [note(`n${i}`, 500)] }))),
      geometry,
    );
    expect(many.overlong).toBe(true);
    expect(many.pageCount).toBe(6);
    expect(many.pageNotes!.flat()).toEqual(["n0", "n1", "n2", "n3", "n4", "n5"]);
  });

  it("(e) a unit whose notes would pass the cap moves on instead of overflowing the page", () => {
    const plan = planPages(
      blocks([{ h: 100, notes: [note("a", 300)] }, { h: 100, notes: [note("b", 300)] }]),
      geometry,
    );
    // 300 + 12 fits under 432; 600 + 12 does not.
    expect(breaks(plan)).toEqual([[10, undefined]]);
    expect(plan.overlong).toBe(false);
    expect(plan.pageNotes).toEqual([["a"], ["b"]]);
  });

  it("(f) two notes on one page add", () => {
    const plan = planPages(blocks([{ h: 100, notes: [note("a", 20), note("b", 30)] }, { h: 100, notes: [note("c", 40)] }]), geometry);
    expect(plan.reserves).toEqual([20 + 30 + 40 + 12]);
    expect(plan.pageNotes).toEqual([["a", "b", "c"]]);
  });

  it("(g) the same input gives the same plan; note order on a page does not move a break", () => {
    const make = (order: NoteRef[]) =>
      blocks([{ h: 300, notes: order }, { h: 300 }, { h: 300, notes: [note("z", 80)] }, { lines: 8 }]);
    const ab = [note("a", 40), note("b", 70)];
    expect(planPages(make(ab), geometry)).toEqual(planPages(make(ab), geometry));
    const swapped = planPages(make([ab[1], ab[0]]), geometry);
    const plain = planPages(make(ab), geometry);
    expect(swapped.boundaries).toEqual(plain.boundaries);
    expect(swapped.reserves).toEqual(plain.reserves);
  });

  it("(h) the flat reserve and the notes both apply", () => {
    // B ends at 16+100+16+640 = 772: fits under 864 - 100 = 764? No: 772 > 764 -> moves even without notes.
    const flatOnly = planPages(blocks([{ h: 100 }, { h: 600 }]), { ...geometry, reserve: 100 });
    expect(flatOnly.boundaries).toEqual([]);
    // 732 ends at 764 - a 600 block ends at 732; with a 60 px note (72) the limit is 864 - 100 - 72 = 692.
    const both = planPages(blocks([{ h: 100 }, { h: 600, notes: [note("n", 60)] }]), { ...geometry, reserve: 100 });
    expect(breaks(both)).toEqual([[10, undefined]]);
    expect(both.pageNotes).toEqual([[], ["n"]]);
    // The second page keeps both too.
    expect(both.reserves).toEqual([0, 72]);
  });

  it("a heading that moves with its block takes its notes along", () => {
    const all = blocks([{ h: 600 }, { h: 30, notes: [note("h", 40)] }, { h: 200 }]);
    all[1].heading = true;
    const plan = planPages(all, geometry);
    expect(breaks(plan)).toEqual([[10, undefined]]);
    expect(plan.pageNotes).toEqual([[], ["h"]]);
    expect(plan.reserves).toEqual([0, 52]);
  });

  it("a note is counted on the page where its page starts after a page break gap", () => {
    // A block taller than a page runs across the gap: its notes belong to the page it starts on.
    const plan = planPages(blocks([{ h: 1200, notes: [note("t", 20)] }, { h: 100 }]), geometry);
    expect(plan.pageNotes![0]).toEqual(["t"]);
    expect(plan.pageCount).toBeGreaterThan(1);
    expect(pitch).toBeGreaterThan(content);
  });
});

describe("planPages with a repeated header row (card RP-11)", () => {
  const head = { pos: 5, height: 40 };
  /**
   * A table laid out continuously with no margins: an optional block of `before` px, then a header row of 40 px (a
   * heading unit) and `count` body rows of `rowH` px, each carrying `repeat` when `repeating` is true.
   */
  function table(opts: { before?: number; count: number; rowH: number; repeating?: boolean }): BlockBox[] {
    const out: BlockBox[] = [];
    let y = 0;
    const add = (h: number, extra: Partial<BlockBox> = {}) => {
      out.push({ pos: out.length * 10, top: y, height: h, mt: 0, mb: 0, spacer: false, pageBreak: false, heading: false, ...extra });
      y += h;
    };
    if (opts.before) add(opts.before);
    add(40, { heading: true });
    for (let i = 0; i < opts.count; i++) add(opts.rowH, opts.repeating ? { repeat: head } : {});
    return out;
  }
  const at = (plan: ReturnType<typeof planPages>) => plan.boundaries.map((b) => b.pos / 10);

  it("(a) a page that starts with a body row loses the header's height from its text area", () => {
    // Page 1: header + 6 rows of 120 (40 + 720 = 760); row 7 ends at 880 > 864, so it starts page 2.
    // Page 2 text top is 1088. Without a header copy it holds 7 rows (840 <= 864); with a 40 px copy only 6.
    const plain = planPages(table({ count: 20, rowH: 120 }), geometry);
    expect(at(plain)).toEqual([7, 14]);
    const repeating = planPages(table({ count: 20, rowH: 120, repeating: true }), geometry);
    expect(at(repeating)).toEqual([7, 13, 19]);
  });

  it("(b) every boundary before a body row carries the repeat, and none before the header does", () => {
    const plan = planPages(table({ count: 20, rowH: 120, repeating: true }), geometry);
    expect(plan.boundaries.every((b) => b.repeat?.pos === 5 && b.repeat.height === 40)).toBe(true);
    const moved = planPages(table({ before: 780, count: 4, rowH: 120, repeating: true }), geometry);
    expect(moved.boundaries[0]).not.toHaveProperty("repeat");
  });

  it("(c) a header row is never alone at the bottom of a page: it moves with the first body row", () => {
    // The 780 px block leaves 84 px: the 40 px header fits, the 120 px row does not, so both start page 2.
    const plan = planPages(table({ before: 780, count: 4, rowH: 120, repeating: true }), geometry);
    expect(at(plan)).toEqual([1]);
    expect(plan.pageCount).toBe(2);
  });

  it("(d) the first body row on page 2 sits one header height below the text top, and so do later breaks", () => {
    // Rows of 424: header 40 + 424 = 464, a second row would end at 888 > 864: it starts page 2 at 1088 + 40.
    const plan = planPages(table({ count: 4, rowH: 424, repeating: true }), geometry);
    expect(at(plan)).toEqual([2, 3, 4]);
    // 1128 + 424 = 1552 <= 1952, 1552 + 424 = 1976 > 1952: one body row per page after the first; without the copy
    // two rows fit (1088 + 848 = 1936).
    const plain = planPages(table({ count: 4, rowH: 424 }), geometry);
    expect(at(plain)).toEqual([2, 4]);
  });

  it("(e) a row taller than a page still ends the plan, and the next row starts a page", () => {
    const plan = planPages(table({ count: 3, rowH: 1200, repeating: true }), geometry);
    expect(plan.pageCount).toBeGreaterThan(2);
    expect(plan.boundaries.length).toBeGreaterThanOrEqual(2);
  });

  it("(f) the same input gives the same plan", () => {
    expect(planPages(table({ count: 30, rowH: 90, repeating: true }), geometry)).toEqual(
      planPages(table({ count: 30, rowH: 90, repeating: true }), geometry),
    );
  });

  it("(g) a unit with no repeat is planned exactly as before", () => {
    const before = planPages(table({ count: 30, rowH: 90 }), geometry);
    const withZero = table({ count: 30, rowH: 90 }).map((b) => ({ ...b, repeat: undefined }));
    expect(planPages(withZero, geometry)).toEqual(before);
  });
});

describe("sameBoundaries with a repeated header row (card RP-11)", () => {
  const at = (repeat?: { pos: number; height: number }): Boundary[] => [{ pos: 40, height: 24, split: 10, nested: true, row: { columns: 3 }, ...(repeat && { repeat }) }];
  it("is the same when the header row and its height are", () => {
    expect(sameBoundaries(at({ pos: 5, height: 40 }), at({ pos: 5, height: 40 }))).toBe(true);
  });
  it("differs when a boundary gains, loses or moves its header row", () => {
    expect(sameBoundaries(at(), at({ pos: 5, height: 40 }))).toBe(false);
    expect(sameBoundaries(at({ pos: 5, height: 40 }), at())).toBe(false);
    expect(sameBoundaries(at({ pos: 5, height: 40 }), at({ pos: 9, height: 40 }))).toBe(false);
  });
});

describe("planPages with a heading under a table", () => {
  it("a heading under a table keeps both spaces: the table's gap and its own", () => {
    const box = (pos: number, top: number, height: number, more: Partial<BlockBox> = {}): BlockBox => ({ pos, top, height, mt: 0, mb: 0, spacer: false, pageBreak: false, heading: false, ...more });
    const plan = planPages([
      box(0, 0, 20, { row: { columns: 2 }, depth: 1, mb: 12, boxed: 12 }),
      box(5, 140, 20, { mt: 12, heading: true, spacer: true }),
      box(9, 160, 40), box(12, 200, 40),
    ], { pageHeight: 120, gap: 20, margin: 10, reserve: 0 });
    expect(plan.boundaries.map((b) => [b.pos, b.height])).toEqual([[5, 96]]);
  });
  it("so does a heading under a table that is one piece: one row, or rows tied by one cell", () => {
    const box = (pos: number, top: number, height: number, more: Partial<BlockBox> = {}): BlockBox => ({ pos, top, height, mt: 0, mb: 0, spacer: false, pageBreak: false, heading: false, ...more });
    const plan = planPages([
      box(0, 0, 20, { depth: 1, mb: 12, boxed: 12 }),
      box(5, 140, 20, { mt: 12, heading: true, spacer: true }),
      box(9, 160, 40), box(12, 200, 40),
    ], { pageHeight: 120, gap: 20, margin: 10, reserve: 0 });
    expect(plan.boundaries.map((b) => [b.pos, b.height])).toEqual([[5, 96]]);
  });
  it("under a quote that ends in a table, only the table's own gap is added; the quote's space and the heading's merge", () => {
    const box = (pos: number, top: number, height: number, more: Partial<BlockBox> = {}): BlockBox => ({ pos, top, height, mt: 0, mb: 0, spacer: false, pageBreak: false, heading: false, ...more });
    // 20 + 12 (the table's) + 16 (the quote's, the larger of 16 and 12) + 20 + 30 = 98: all of it fits the 100.
    const plan = planPages([
      box(0, 0, 20, { depth: 1, mb: 28, boxed: 12 }),
      box(5, 140, 20, { mt: 12, heading: true, spacer: true }),
      box(9, 160, 30),
    ], { pageHeight: 120, gap: 20, margin: 10, reserve: 0 });
    expect(plan.boundaries).toEqual([]);
  });
});
