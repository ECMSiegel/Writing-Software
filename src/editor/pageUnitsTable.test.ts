import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSchema } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";
import { documentExtensions } from "./extensions";
import { measureUnits } from "./pageUnits";
import { tableSwitch } from "./pageUnitsTable";

// Node has no DOM: a small stand-in for the element calls measureUnits makes.
class FakeEl {
  offsetParent: FakeEl | null = null;
  offsetHeight = 50;
  offsetWidth = 600;
  previousElementSibling: FakeEl | null = null;
  parentElement: FakeEl | null = null;
  classList = { contains: () => false };
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  constructor(public offsetTop = 0) {}
  getBoundingClientRect() {
    return { top: this.offsetTop, bottom: this.offsetTop + 50, height: 50, width: 600, left: 0 };
  }
  querySelectorAll() {
    return [];
  }
}

const schema = getSchema(documentExtensions());
const text = (t: string) => ({ type: "text", text: t });
const p = (t: string) => ({ type: "paragraph", content: [text(t)] });
const cell = (t: string, attrs?: Record<string, unknown>) => ({ type: "tableCell", ...(attrs ? { attrs } : {}), content: [p(t)] });
const row = (...cells: unknown[]) => ({ type: "tableRow", content: cells });
const head = (t: string, attrs?: Record<string, unknown>) => ({ type: "tableHeader", ...(attrs ? { attrs } : {}), content: [p(t)] });

/** intro, a table of the given rows, outro. */
const makeDoc = (rows: unknown[]) =>
  schema.nodeFromJSON({ type: "doc", content: [p("intro"), { type: "table", content: rows }, p("outro")] });

const plain = [
  row(cell("a1"), cell("a2"), cell("a3")),
  row(cell("b1"), cell("b2"), cell("b3")),
  row(cell("c1"), cell("c2"), cell("c3")),
  row(cell("d1"), cell("d2"), cell("d3")),
];
const withRowspan = [
  row(cell("a1"), cell("a2", { rowspan: 2 }), cell("a3")),
  row(cell("b1"), cell("b3")),
  row(cell("c1"), cell("c2"), cell("c3")),
];

/** A fake view over `doc`: every node has an element, stacked 60 px apart. */
function fakeView(doc: ReturnType<typeof makeDoc>) {
  const surface = new FakeEl();
  const elements = new Map<number, FakeEl>();
  let n = 0;
  doc.descendants((_node, pos) => {
    const el = new FakeEl(n++ * 60);
    el.offsetParent = surface;
    el.parentElement = surface;
    elements.set(pos, el);
  });
  const view = { state: { doc }, nodeDOM: (pos: number) => elements.get(pos) ?? null } as unknown as EditorView;
  return { view, surface: surface as unknown as HTMLElement };
}

const tablePos = (doc: ReturnType<typeof makeDoc>) => doc.child(0).nodeSize;
const rowPositions = (doc: ReturnType<typeof makeDoc>) => {
  const table = doc.child(1);
  const out: number[] = [];
  let pos = tablePos(doc) + 1;
  table.forEach((r) => {
    out.push(pos);
    pos += r.nodeSize;
  });
  return out;
};

beforeEach(() => {
  vi.stubGlobal("HTMLElement", FakeEl);
  vi.stubGlobal("getComputedStyle", () => ({ marginTop: "0px", marginBottom: "0px" }));
  tableSwitch.rows = true;
  tableSwitch.merged = false; // card RP-10 turned merged cells on; the cases of card RP-9 look at the switch off
  tableSwitch.header = false; // card RP-11 turned the repeated header row on
});
afterEach(() => {
  vi.unstubAllGlobals();
  tableSwitch.rows = true;
  tableSwitch.merged = true;
  tableSwitch.header = true;
});

describe("collectTable with tableSwitch.rows on (card RP-9)", () => {
  it("makes one unit per row, at depth 1; the first row starts where the table starts", () => {
    const doc = makeDoc(plain);
    const { view, surface } = fakeView(doc);
    const units = measureUnits(view, surface, 1).units;
    const rows = rowPositions(doc);
    // intro, four rows, outro.
    expect(units).toHaveLength(6);
    expect(units.map((u) => u.depth)).toEqual([undefined, 1, 1, 1, 1, undefined]);
    expect(units[1].pos).toBe(tablePos(doc));
    expect(units.slice(2, 5).map((u) => u.pos)).toEqual(rows.slice(1));
    expect(new Set(units.map((u) => u.pos)).size).toBe(units.length);
  });

  it("never enters a cell: no unit sits inside a row", () => {
    const doc = makeDoc(plain);
    const { view, surface } = fakeView(doc);
    const units = measureUnits(view, surface, 1).units;
    const rows = rowPositions(doc);
    const insideRow = (pos: number) => rows.some((r, i) => pos > r && pos < r + doc.child(1).child(i).nodeSize);
    expect(units.filter((u) => insideRow(u.pos))).toEqual([]);
    expect(units.every((u) => u.lines === undefined || u.depth === undefined)).toBe(true);
  });

  it("marks every row but the first as a table row with the column count (the first row's break is the table's own, drawn before it)", () => {
    const doc = makeDoc(plain);
    const { view, surface } = fakeView(doc);
    const units = measureUnits(view, surface, 1).units;
    expect(units[1].row).toBeUndefined();
    expect(units.slice(2, 5).map((u) => u.row)).toEqual([{ columns: 3 }, { columns: 3 }, { columns: 3 }]);
    expect(units[0].row).toBeUndefined();
    expect(units[5].row).toBeUndefined();
  });

  it("counts a colspan cell as its columns", () => {
    const doc = makeDoc([row(cell("a", { colspan: 2 }), cell("b")), row(cell("c"), cell("d"), cell("e"))]);
    const { view, surface } = fakeView(doc);
    expect(measureUnits(view, surface, 1).units[2].row).toEqual({ columns: 3 });
  });

  it("keeps a table with a rowspan cell as one unit while tableSwitch.merged is off", () => {
    const doc = makeDoc(withRowspan);
    const { view, surface } = fakeView(doc);
    const units = measureUnits(view, surface, 1).units;
    expect(units).toHaveLength(3);
    expect(units[1]).toMatchObject({ pos: tablePos(doc) });
    expect(units[1].depth).toBeUndefined();
    expect(units[1].row).toBeUndefined();
  });

  it("keeps a table whole when the switch is off", () => {
    tableSwitch.rows = false;
    const doc = makeDoc(plain);
    const { view, surface } = fakeView(doc);
    const units = measureUnits(view, surface, 1).units;
    expect(units).toHaveLength(3);
    expect(units.every((u) => u.depth === undefined)).toBe(true);
  });
});

describe("collectTable with tableSwitch.merged on (card RP-10)", () => {
  beforeEach(() => {
    tableSwitch.merged = true;
  });

  /** The table's units: [first row index, row count] of each, read from the positions. */
  function groups(rows: unknown[]) {
    const doc = makeDoc(rows);
    const { view, surface } = fakeView(doc);
    const units = measureUnits(view, surface, 1).units.filter((u) => u.depth === 1);
    const starts = [tablePos(doc), ...rowPositions(doc).slice(1)];
    return { doc, units, spans: units.map((u) => starts.indexOf(u.pos)) };
  }

  it("ties the rows a rowspan cell covers into one unit; rows beside it stay single", () => {
    // rows 1-2 tied (a2 spans two rows), row 3 alone.
    const { doc, units, spans } = groups(withRowspan);
    expect(spans).toEqual([0, 2]);
    expect(units[0].pos).toBe(tablePos(doc));
    expect(units[1].pos).toBe(rowPositions(doc)[2]);
  });

  it("a tied group is as tall as its rows together and is no table row of its own at the table's top", () => {
    const { units } = groups(withRowspan);
    expect(units.map((u) => u.height)).toEqual([100, 50]);
    expect(units[0].row).toBeUndefined();
    expect(units[1].row).toEqual({ columns: 3 });
  });

  it("splits a table with rows 5 to 8 tied only before row 5 and after row 8", () => {
    const rows = Array.from({ length: 12 }, (_, i) => {
      if (i === 4) return row(cell("r5c1"), cell("r5c2", { rowspan: 4 }), cell("r5c3"));
      if (i > 4 && i < 8) return row(cell(`r${i + 1}c1`), cell(`r${i + 1}c3`));
      return row(cell(`r${i + 1}c1`), cell(`r${i + 1}c2`), cell(`r${i + 1}c3`));
    });
    const { spans, units } = groups(rows);
    // rows 1-4 single, 5-8 one unit, 9-12 single.
    expect(spans).toEqual([0, 1, 2, 3, 4, 8, 9, 10, 11]);
    expect(units[4].height).toBe(200);
  });

  it("a table in which one cell crosses every row is one unit and never splits", () => {
    const rows = [
      row(cell("a1"), cell("a2", { rowspan: 4 })),
      row(cell("b1")),
      row(cell("c1")),
      row(cell("d1")),
    ];
    const { spans, units } = groups(rows);
    expect(spans).toEqual([0]);
    expect(units[0].height).toBe(200);
  });

  it("a colspan cell does not tie rows", () => {
    const { spans } = groups([row(cell("a", { colspan: 2 }), cell("b")), row(cell("c"), cell("d", { colspan: 2 })), row(cell("e"), cell("f"), cell("g"))]);
    expect(spans).toEqual([0, 1, 2]);
  });

  it("a rowspan that starts in the middle of a row ties from that row", () => {
    const rows = [
      row(cell("a1"), cell("a2"), cell("a3")),
      row(cell("b1"), cell("b2", { rowspan: 2 }), cell("b3")),
      row(cell("c1"), cell("c3")),
      row(cell("d1"), cell("d2"), cell("d3")),
    ];
    expect(groups(rows).spans).toEqual([0, 1, 3]);
  });

  it("rowspans that overlap chain into one group", () => {
    const rows = [
      row(cell("a1", { rowspan: 2 }), cell("a2"), cell("a3")),
      row(cell("b2"), cell("b3", { rowspan: 2 })),
      row(cell("c1"), cell("c2")),
      row(cell("d1"), cell("d2"), cell("d3")),
    ];
    // rows 1-2 tied by a1, rows 2-3 tied by b3: rows 1-3 one group.
    expect(groups(rows).spans).toEqual([0, 3]);
  });

  it("gives a multi-row group no bottom margin of its own (the rows inside it are not margins) and keeps a single row's", () => {
    vi.stubGlobal("getComputedStyle", () => ({ marginTop: "0px", marginBottom: "7px" }));
    const { units } = groups(withRowspan);
    expect(units.map((u) => u.mb)).toEqual([0, 7]);
  });

  it("with a rowspan-free table the rows are single units, as with merged off", () => {
    expect(groups(plain).spans).toEqual([0, 1, 2, 3]);
  });
});

describe("collectTable with tableSwitch.header on (card RP-11)", () => {
  beforeEach(() => {
    tableSwitch.header = true;
  });
  const headed = [
    row(head("H1"), head("H2"), head("H3")),
    row(cell("b1"), cell("b2"), cell("b3")),
    row(cell("c1"), cell("c2"), cell("c3")),
    row(cell("d1"), cell("d2"), cell("d3")),
  ];
  const tableUnits = (rows: unknown[]) => {
    const doc = makeDoc(rows);
    const { view, surface } = fakeView(doc);
    return { doc, units: measureUnits(view, surface, 1).units.filter((u) => u.depth === 1) };
  };

  it("marks the header row as a heading (it keeps with the next row) and gives every later row the header to repeat", () => {
    const { doc, units } = tableUnits(headed);
    const first = rowPositions(doc)[0];
    expect(units.map((u) => u.heading)).toEqual([true, false, false, false]);
    expect(units[0].repeat).toBeUndefined();
    expect(units.slice(1).map((u) => u.repeat)).toEqual([
      { pos: first, height: 50 },
      { pos: first, height: 50 },
      { pos: first, height: 50 },
    ]);
  });

  it("counts every leading header row, and only the leading ones", () => {
    const { doc, units } = tableUnits([
      row(head("A"), head("B")),
      row(head("C"), head("D")),
      row(cell("e"), cell("f")),
      row(head("g"), cell("h")),
      row(cell("i"), cell("j")),
    ]);
    expect(units.map((u) => !!u.heading)).toEqual([true, true, false, false, false]);
    expect(units[2].repeat).toEqual({ pos: rowPositions(doc)[0], height: 100 });
    expect(units[0].repeat).toBeUndefined();
    expect(units[1].repeat).toBeUndefined();
  });

  it("a table with no header cells has no repeat and no heading", () => {
    const { units } = tableUnits(plain);
    expect(units.every((u) => !u.repeat && !u.heading)).toBe(true);
  });

  it("a row that has only some header cells is not a header row", () => {
    const { units } = tableUnits([row(head("a"), cell("b")), row(cell("c"), cell("d")), row(cell("e"), cell("f"))]);
    expect(units.every((u) => !u.repeat && !u.heading)).toBe(true);
  });

  it("a table made only of header rows repeats nothing", () => {
    const { units } = tableUnits([row(head("a"), head("b")), row(head("c"), head("d"))]);
    expect(units.every((u) => !u.repeat && !u.heading)).toBe(true);
  });

  it("repeats nothing when the switch is off", () => {
    tableSwitch.header = false;
    const { units } = tableUnits(headed);
    expect(units.every((u) => !u.repeat && !u.heading)).toBe(true);
  });

  it("still marks the break rows: every row but the first keeps its table row shape", () => {
    const { units } = tableUnits(headed);
    expect(units.map((u) => u.row)).toEqual([undefined, { columns: 3 }, { columns: 3 }, { columns: 3 }]);
  });

  it("with merged cells, a header row that no merged cell ties to the body repeats", () => {
    tableSwitch.merged = true;
    const rows = [
      row(head("H1"), head("H2"), head("H3")),
      row(cell("b1"), cell("b2", { rowspan: 2 }), cell("b3")),
      row(cell("c1"), cell("c3")),
      row(cell("d1"), cell("d2"), cell("d3")),
    ];
    const { doc, units } = tableUnits(rows);
    expect(units.map((u) => !!u.heading)).toEqual([true, false, false]);
    expect(units[0].repeat).toBeUndefined();
    expect(units.slice(1).map((u) => u.repeat)).toEqual([
      { pos: rowPositions(doc)[0], height: 50 },
      { pos: rowPositions(doc)[0], height: 50 },
    ]);
  });

  it("with merged cells, header rows tied to each other repeat together", () => {
    tableSwitch.merged = true;
    const rows = [
      row(head("H1"), head("H2", { rowspan: 2 }), head("H3")),
      row(head("x1"), head("x3")),
      row(cell("c1"), cell("c2"), cell("c3")),
      row(cell("d1"), cell("d2"), cell("d3")),
    ];
    const { units } = tableUnits(rows);
    expect(units.map((u) => !!u.heading)).toEqual([true, false, false]);
    expect(units[1].repeat?.height).toBe(100);
  });

  it("with merged cells, a header row tied to a body row by a merged cell repeats nothing", () => {
    tableSwitch.merged = true;
    const rows = [
      row(head("H1"), head("H2", { rowspan: 2 }), head("H3")),
      row(cell("b1"), cell("b3")),
      row(cell("c1"), cell("c2"), cell("c3")),
    ];
    const { units } = tableUnits(rows);
    expect(units.every((u) => !u.repeat && !u.heading)).toBe(true);
  });
});
