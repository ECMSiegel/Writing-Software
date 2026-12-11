import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSchema } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";
import { documentExtensions } from "./extensions";
import { collectors, measureUnits, type UnitCollector } from "./pageUnits";
import { codeSwitch } from "./pageUnitsCode";
import { listSwitch } from "./pageUnitsList";
import { quoteSwitch } from "./pageUnitsQuote";
import { tableSwitch } from "./pageUnitsTable";

// Node has no DOM: a small stand-in for the element calls measureUnits makes.
class FakeEl {
  offsetParent: FakeEl | null = null;
  offsetHeight = 50;
  offsetWidth = 600;
  previousElementSibling = null;
  parentElement: FakeEl | null = null;
  classList = { contains: () => false };
  style = {};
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
const doc = schema.nodeFromJSON({
  type: "doc",
  content: [
    p("intro"),
    { type: "bulletList", content: [{ type: "listItem", content: [p("one")] }, { type: "listItem", content: [p("two")] }] },
    { type: "blockquote", content: [p("quoted one"), p("quoted two")] },
    { type: "codeBlock", content: [text("a\nb")] },
    {
      type: "table",
      content: [
        { type: "tableRow", content: [{ type: "tableCell", content: [p("c1")] }, { type: "tableCell", content: [p("c2")] }] },
      ],
    },
    { type: "heading", attrs: { level: 2 }, content: [text("head")] },
    { type: "pageBreak" },
  ],
});

/** A fake view over `doc`: every node has an element, stacked 60 px apart. */
function fakeView() {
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

const topLevel: { name: string; pos: number }[] = [];
doc.forEach((node, offset) => topLevel.push({ name: node.type.name, pos: offset }));

beforeEach(() => {
  // Card RP-3 turned list items on; these tests look at the walker with the lists as one unit.
  listSwitch.items = false;
  listSwitch.inside = false;
  quoteSwitch.split = false; // card RP-5 turned quote splitting on
  quoteSwitch.bar = false; // card RP-6 turned the quote bar on
  codeSwitch.split = false; // card RP-7 turned code splitting on
  tableSwitch.rows = false; // card RP-9 turned table rows on
  tableSwitch.merged = false; // card RP-10 turned merged cells on
  tableSwitch.header = false; // card RP-11 turned the repeated header row on
  vi.stubGlobal("HTMLElement", FakeEl);
  vi.stubGlobal("getComputedStyle", () => ({ marginTop: "16px", marginBottom: "16px" }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  listSwitch.items = true;
  listSwitch.inside = true;
  quoteSwitch.split = true;
  quoteSwitch.bar = true;
  codeSwitch.split = true;
  tableSwitch.rows = true;
  tableSwitch.merged = true;
  tableSwitch.header = true;
});

describe("measureUnits with every switch off", () => {
  it("has all switches off (the list, quote, code and table switches are turned off in beforeEach: cards RP-3 to RP-5, RP-7 and RP-9 ship them on)", () => {
    expect(listSwitch).toEqual({ items: false, inside: false });
    expect(quoteSwitch).toEqual({ split: false, bar: false });
    expect(codeSwitch).toEqual({ split: false });
    expect(tableSwitch).toEqual({ rows: false, merged: false, header: false });
  });

  it("makes one unit per top-level node, at the positions doc.forEach gives", () => {
    const { view, surface } = fakeView();
    const out = measureUnits(view, surface, 1);
    expect(out.units.map((u) => u.pos)).toEqual(topLevel.map((t) => t.pos));
    expect(out.doms).toHaveLength(topLevel.length);
    expect(out.glyphs).toHaveLength(topLevel.length);
    expect(out.natural).toHaveLength(topLevel.length);
    expect(out.units.every((u) => u.depth === undefined)).toBe(true);
    expect(out.units.map((u) => u.heading)).toEqual(topLevel.map((t) => t.name === "heading"));
    expect(out.units.map((u) => u.pageBreak)).toEqual(topLevel.map((t) => t.name === "pageBreak"));
    expect(out.units[0]).toMatchObject({ top: 0, height: 50, mt: 16, mb: 16, spacer: false });
  });

  it("gives lines to paragraphs only, and to a code block only once codeSwitch.split is on", () => {
    const { view, surface } = fakeView();
    const names = topLevel.map((t) => t.name);
    const hasLines = () => measureUnits(view, surface, 1).units.map((u) => typeof u.lines === "function");
    expect(hasLines()).toEqual(names.map((name) => name === "paragraph"));
    codeSwitch.split = true;
    expect(hasLines()).toEqual(names.map((name) => name === "paragraph" || name === "codeBlock"));
  });

  it("skips a node that has no element", () => {
    const { view, surface } = fakeView();
    const missing = topLevel[1].pos;
    const gappy = { state: view.state, nodeDOM: (pos: number) => (pos === missing ? null : view.nodeDOM(pos)) } as unknown as EditorView;
    expect(measureUnits(gappy, surface, 1).units.map((u) => u.pos)).not.toContain(missing);
  });
});

describe("measureUnits with a collector that descends", () => {
  const original = { ...collectors };
  afterEach(() => Object.assign(collectors, original));

  it("makes one unit per child of a quote; the first child starts where the quote starts", () => {
    const quote = topLevel.find((t) => t.name === "blockquote")!;
    const descend: UnitCollector = (node, offset, dom, depth, _ctx, api) => {
      api.descend(node, offset, dom, depth);
      return true;
    };
    collectors.blockquote = descend;
    const { view, surface } = fakeView();
    const units = measureUnits(view, surface, 1).units;
    expect(units.map((u) => u.pos)).toEqual([
      ...topLevel.filter((t) => t.pos < quote.pos).map((t) => t.pos),
      quote.pos,
      quote.pos + 1 + doc.child(2).child(0).nodeSize,
      ...topLevel.filter((t) => t.pos > quote.pos).map((t) => t.pos),
    ]);
    const inside = units.filter((u) => u.depth === 1);
    expect(inside).toHaveLength(2);
    expect(inside[0].pos).toBe(quote.pos);
    expect(inside[1].pos).toBeGreaterThan(quote.pos);
    expect(new Set(units.map((u) => u.pos)).size).toBe(units.length);
  });

  it("passes a per-unit hook to every unit beneath, adding bar lists outermost first (card RP-6)", () => {
    const quote = topLevel.find((t) => t.name === "blockquote")!;
    collectors.blockquote = (node, offset, dom, depth, _ctx, api) => {
      api.descend(node, offset, dom, depth, () => ({ bar: [{ left: -18, width: 2 }] }));
      return true;
    };
    collectors.paragraph = (node, offset, dom, depth, _ctx, api) => {
      api.leaf(node, offset, dom, depth, { bar: [{ left: 0, width: 1 }] });
      return true;
    };
    const { view, surface } = fakeView();
    const units = measureUnits(view, surface, 1).units;
    const inQuote = units.filter((u) => u.pos >= quote.pos && u.pos < quote.pos + doc.child(2).nodeSize);
    expect(inQuote.length).toBe(2);
    // The collector's own extra comes first, the hook's entry is added after it.
    expect(inQuote.map((u) => u.bar)).toEqual([[{ left: 0, width: 1 }, { left: -18, width: 2 }], [{ left: 0, width: 1 }, { left: -18, width: 2 }]]);
    expect(units.filter((u) => !inQuote.includes(u)).every((u) => u.bar === undefined || u.bar.length === 1)).toBe(true);
  });

  it("a list descending twice: the first block of the first item starts at the list", () => {
    const list = topLevel.find((t) => t.name === "bulletList")!;
    const descend: UnitCollector = (node, offset, dom, depth, _ctx, api) => {
      api.descend(node, offset, dom, depth);
      return true;
    };
    collectors.bulletList = descend;
    collectors.listItem = descend;
    const { view, surface } = fakeView();
    const units = measureUnits(view, surface, 1).units.filter((u) => (u.depth ?? 0) > 0);
    expect(units.map((u) => u.depth)).toEqual([2, 2]);
    expect(units[0].pos).toBe(list.pos);
    expect(units[1].pos).toBeGreaterThan(list.pos);
  });

  it("lets a collector set optional fields on a unit through leaf's extra", () => {
    collectors.table = (node, offset, dom, depth, _ctx, api) => {
      api.leaf(node, offset, dom, depth, { row: { columns: 2 }, bar: [{ left: 1, width: 2 }] });
      return true;
    };
    const { view, surface } = fakeView();
    const units = measureUnits(view, surface, 1).units;
    const table = units.find((u) => u.row);
    expect(table).toMatchObject({ row: { columns: 2 }, bar: [{ left: 1, width: 2 }] });
    expect(units.filter((u) => u.row)).toHaveLength(1);
  });

  it("emitting no unit for a node leaves it out", () => {
    collectors.blockquote = () => true;
    const { view, surface } = fakeView();
    const quote = topLevel.find((t) => t.name === "blockquote")!;
    expect(measureUnits(view, surface, 1).units.map((u) => u.pos)).not.toContain(quote.pos);
  });
});

describe("measureUnits with note heights (card RP-14)", () => {
  const ref = (id: string, top: number) => ({
    dataset: { footnoteId: id },
    getBoundingClientRect: () => ({ top, height: 10, bottom: top + 10, left: 0, width: 5 }),
  });
  beforeEach(() => {
    // Three text lines, 24 px apart (client px); the paragraph starts at client 0 and its lines' tops come out 0, 2 and 26.
    const lines = [0, 24, 48].map((top) => ({ top, bottom: top + 20, height: 20 }));
    vi.stubGlobal("NodeFilter", { SHOW_TEXT: 4 });
    vi.stubGlobal("document", {
      createRange: () => ({ selectNodeContents: () => undefined, getClientRects: () => lines }),
      createTreeWalker: () => {
        let done = false;
        return { nextNode: () => (done ? null : ((done = true), {})) };
      },
    });
  });
  /** A view whose first paragraph holds three references and whose table holds one. */
  function withRefs() {
    const { view, surface } = fakeView();
    const paragraph = view.nodeDOM(0) as unknown as FakeEl;
    paragraph.querySelectorAll = () => [ref("a", 30), ref("a", 40), ref("ghost", 5), ref("b", 2)] as never;
    const tablePos = topLevel.find((t) => t.name === "table")!.pos;
    (view.nodeDOM(tablePos) as unknown as FakeEl).querySelectorAll = () => [ref("c", 0)] as never;
    return { view, surface };
  }

  it("leaves units without notes when no heights are given", () => {
    const { view, surface } = withRefs();
    expect(measureUnits(view, surface, 1).units.every((u) => u.notes === undefined)).toBe(true);
  });

  it("collects each known note once, at its first reference, and ignores unknown ids", () => {
    const { view, surface } = withRefs();
    const heights = new Map([["a", 20], ["b", 30], ["c", 40]]);
    const units = measureUnits(view, surface, 1, heights).units;
    const table = units.find((u) => u.pos === topLevel.find((t) => t.name === "table")!.pos)!;
    expect(units[0].notes?.map((n) => [n.id, n.height])).toEqual([["a", 20], ["b", 30]]);
    // A unit that reports no lines gives its notes no line.
    expect(table.notes).toEqual([{ id: "c", height: 40 }]);
    expect(units.filter((u) => u.notes).length).toBe(2);
  });

  it("names the line a reference is on for a paragraph", () => {
    const { view, surface } = withRefs();
    const units = measureUnits(view, surface, 1, new Map([["a", 20], ["b", 30]])).units;
    const out = units[0].lines!();
    expect(out).toHaveLength(3);
    // "a" sits at client y 30..40 (middle 35): the last line starting at or above it; "b" at 2..12 is on line 0 or 1.
    const byId = Object.fromEntries(units[0].notes!.map((n) => [n.id, n.line]));
    expect(out).toEqual([0, 2, 26]);
    expect(byId.a).toBe(2);
    expect(byId.b).toBe(1);
  });
});
