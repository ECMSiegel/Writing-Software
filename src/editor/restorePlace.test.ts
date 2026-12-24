import { describe, expect, it, vi } from "vitest";
import { getSchema, type JSONContent } from "@tiptap/core";
import type { Editor } from "@tiptap/react";
import { documentExtensions } from "./extensions";
import { capturePlace, type Place } from "./placeMemory";
import { applyPlace, followCaret, linePx, recordPlace, relativeLine, visibleLine, type PlaceOps } from "./restorePlace";

// The unit tests have no page: the zoom probes answer as an unzoomed Chromium.
vi.mock("../components/floating", () => ({ reportsUnzoomedRects: () => false, totalZoom: () => 1 }));

const editor = {} as Editor;
const place: Place = { sel: { from: 4, to: 9 }, line: { pos: 2, y: 0.25 }, content: { type: "doc" }, atTop: false };

/** Ops that write down what was called, in order. */
function recorder() {
  const calls: string[] = [];
  const got: { place?: Place; range?: { from: number; to: number } } = {};
  const ops: PlaceOps = {
    restoreLine: (_editor, p) => { calls.push("restoreLine"); got.place = p; },
    setCaret: (_editor, range) => { calls.push("setCaret"); got.range = range; },
    focus: () => { calls.push("focus"); },
    followCaret: () => { calls.push("followCaret"); },
  };
  return { calls, got, ops };
}

describe("applyPlace (W20, K11.3)", () => {
  it("puts back the line, then the caret, then the keyboard, and never follows the caret", () => {
    const { calls, got, ops } = recorder();
    applyPlace(editor, place, {}, ops);
    expect(calls).toEqual(["restoreLine", "setCaret", "focus"]);
    expect(got.range).toEqual({ from: 4, to: 9 });
  });
  it("follows the caret last when asked to", () => {
    const { calls, ops } = recorder();
    applyPlace(editor, place, { toCaret: true }, ops);
    expect(calls).toEqual(["restoreLine", "setCaret", "focus", "followCaret"]);
  });
  it("leaves the keyboard alone when told to", () => {
    const { calls, ops } = recorder();
    applyPlace(editor, place, { focus: false }, ops);
    expect(calls).toEqual(["restoreLine", "setCaret"]);
  });
  it("puts the caret on the selection it is given", () => {
    const { got, ops } = recorder();
    applyPlace(editor, place, { select: { from: 11, to: 12 } }, ops);
    expect(got.range).toEqual({ from: 11, to: 12 });
  });
  it("hands a place at the top to restoreLine as it is", () => {
    const { got, ops } = recorder();
    const top: Place = { ...place, atTop: true };
    applyPlace(editor, top, {}, ops);
    expect(got.place).toBe(top);
  });
});

describe("linePx (W20, K11.4)", () => {
  it("turns the stored fraction into pixels of the view as it is now", () => {
    expect(linePx({ pos: 1, y: 0.25 }, 800)).toBe(200);
    expect(linePx({ pos: 1, y: 0.25 }, 200)).toBe(50);
  });
});

const schema = getSchema(documentExtensions());
const paragraph = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });
const document = (...content: JSONContent[]) => schema.nodeFromJSON({ type: "doc", content });

/** An editor whose position `pos` is a 20 px line at `pos * 20` less the scroll, in a view from 100 to 500. */
function drawn({ caret, scrollTop }: { caret: number; scrollTop: number }) {
  const scroller = { scrollTop, getBoundingClientRect: () => ({ top: 100, height: 400 }) };
  return {
    state: { selection: { from: caret, to: caret + 1, toJSON: () => null }, doc: document(paragraph("x".repeat(198))) },
    view: {
      dom: { closest: () => scroller },
      coordsAtPos: (pos: number) => ({ top: 100 + pos * 20 - scrollTop, bottom: 120 + pos * 20 - scrollTop }),
    },
    getJSON: () => ({ type: "doc", content: [] }),
  } as unknown as Editor;
}

describe("recordPlace (W20)", () => {
  it("records the caret's line while it is on screen", () => {
    const got = recordPlace("R", "on", drawn({ caret: 55, scrollTop: 1000 }));
    expect(got.line).toEqual({ pos: 55, y: 0.275 });
    expect(got.sel).toEqual({ from: 55, to: 56 });
    expect(got.atTop).toBe(false);
    expect(got.content).toEqual({ type: "doc", content: [] });
    expect(capturePlace("R", "on")).toBe(got);
  });
  it("records the line at the top of the view when the caret is off screen, and keeps the caret", () => {
    const got = recordPlace("R", "off", drawn({ caret: 3, scrollTop: 1000 }));
    expect(got.line.pos).toBe(50);
    expect(got.line.y).toBeGreaterThan(0);
    expect(got.line.y).toBeLessThan(1);
    expect(got.sel).toEqual({ from: 3, to: 4 });
  });
  it("records a view at the top too", () => {
    const got = recordPlace("R", "top", drawn({ caret: 0, scrollTop: 0 }));
    expect(got.atTop).toBe(true);
    expect(capturePlace("R", "top")).toBe(got);
  });
});

/** An editor that draws `doc` as a page does: 20 px lines (one a paragraph), blocks below each other, the cells of a
 *  row side by side and as tall as their row, `rowspan` counted. Rects answer like ProseMirror's `coordsAtPos`: inside
 *  a paragraph its line, between blocks the top edge of the next one (or, asked for the side before, the bottom edge
 *  of the one before), else the bottom edge of the last. As engines do, it gives an all-zero rect, whichever side is
 *  asked for, at the end of a paragraph that ends in Hebrew (WebKit; after a vowel point also one step earlier), and
 *  everywhere in a paragraph that begins with "Hidden", which takes no room (every engine). */
function laidOut(doc: ReturnType<typeof document>, view: { height: number; scrollTop: number; caret?: number }) {
  const at = new Map<number, { top: number; bottom: number }>();
  const none = new Set<number>(); // all zero
  const before = new Map<number, number>(); // an edge above a hidden block: where the block before it ends
  const edge = (pos: number, y: number) => at.set(pos, { top: y, bottom: y });
  /** Draws the blocks of `node` from `y` down; `start` is the position before the first one. Returns where they end. */
  const stack = (node: typeof doc, start: number, y: number): number => {
    node.forEach((block, offset) => {
      const pos = start + offset;
      edge(pos, y);
      if (block.textContent.startsWith("Hidden") && block.isTextblock) {
        for (let p = pos; p < pos + block.nodeSize; p++) { at.set(p, { top: y, bottom: y }); none.add(p); }
        if (offset) before.set(pos, y);
        if (block === node.lastChild) none.add(start + node.content.size);
      } else if (block.type.name === "table") y = table(block, pos + 1, y);
      else if (block.isTextblock) {
        for (let p = pos + 1; p < pos + block.nodeSize; p++) at.set(p, { top: y, bottom: y + 20 });
        const end = pos + block.nodeSize - 1;
        if (/[\u05b0-\u05ea]$/.test(block.textContent)) none.add(end);
        if (/[\u05b0-\u05c7]$/.test(block.textContent)) none.add(end - 1);
        y += 20;
      } else y = stack(block, pos + 1, y);
    });
    edge(start + node.content.size, y);
    return y;
  };
  const table = (node: typeof doc, start: number, y: number): number => {
    const ends: number[] = []; // where each row's cells end, by the last row they reach
    node.forEach((row, offset, index) => {
      edge(start + offset, y);
      row.forEach((cell, inRow) => {
        const pos = start + offset + 1 + inRow;
        edge(pos, y);
        const last = index + cell.attrs.rowspan - 1;
        ends[last] = Math.max(ends[last] ?? 0, stack(cell, pos + 1, y));
      });
      y = Math.max(y, ends[index] ?? 0);
      edge(start + offset + 1 + row.content.size, y);
    });
    edge(start + node.content.size, y);
    return y;
  };
  stack(doc, 0, 0);
  const scroller = { scrollTop: view.scrollTop, getBoundingClientRect: () => ({ top: 100, height: view.height }) };
  const editor = {
    state: { selection: { from: view.caret ?? 1, to: view.caret ?? 1, toJSON: () => null }, doc },
    view: {
      dom: { closest: () => scroller },
      coordsAtPos: (pos: number, side = 1) => {
        const edgeBefore = side < 0 ? before.get(pos) : undefined;
        if (none.has(pos) && edgeBefore === undefined) return { top: 0, bottom: 0, left: 0, right: 0 };
        const rect = at.get(pos)!;
        return { top: 100 + rect.top - scroller.scrollTop, bottom: 100 + rect.bottom - scroller.scrollTop, left: 8, right: 8 };
      },
    },
    getJSON: () => ({ type: "doc" }),
  } as unknown as Editor;
  const middle = (pos: number) => (at.get(pos)!.top + at.get(pos)!.bottom) / 2;
  return { editor, middle };
}

describe("recordPlace in a table (W20 repair 1)", () => {
  const cell = (blocks: JSONContent[], rowspan = 1): JSONContent => ({ type: "tableCell", attrs: { rowspan }, content: blocks });
  const row = (...content: JSONContent[]): JSONContent => ({ type: "tableRow", content });
  const table = (...content: JSONContent[]): JSONContent => ({ type: "table", content });
  const lines = (name: string, from: number, count: number) => Array.from({ length: count }, (_, i) => paragraph(`${name} ${from + i}`));
  const after = paragraph("After the table. ".repeat(45));
  const tall = cell(lines("Left", 10, 80));
  const short = cell([paragraph("Right column text. ".repeat(5))]);

  /** The paragraph recorded with the caret on the first line, then the one at the top of a view half as high once the
   *  stored line is back where `linePx` puts it. */
  function recordAndHalve(doc: ReturnType<typeof document>, scrollTop: number) {
    const { editor, middle } = laidOut(doc, { height: 400, scrollTop });
    const { line, sel } = recordPlace("R", "table", editor);
    expect(sel).toEqual({ from: 1, to: 1 });
    expect(line.y).toBeGreaterThanOrEqual(0);
    expect(line.y).toBeLessThan(1);
    const again = middle(line.pos) - linePx(line, 200);
    const shown: string[] = [];
    doc.descendants((node, pos) => {
      if (node.isTextblock && middle(pos + 1) > again && middle(pos + 1) < again + 20) shown.push(node.textContent);
    });
    return { recorded: doc.resolve(line.pos).parent.textContent, shown };
  }

  // Intro is one line, so "Left 40" (the 31st) and the 31st row run from 620 to 640.
  it("records the visible line of a tall cell beside a short one, and it is still at the top of a lower view", () => {
    const got = recordAndHalve(document(paragraph("Intro"), table(row(tall, short)), after), 625);
    expect(got).toEqual({ recorded: "Left 40", shown: ["Left 40"] });
  });
  it("does so whichever side the short cell is on", () => {
    const got = recordAndHalve(document(paragraph("Intro"), table(row(short, tall)), after), 625);
    expect(got).toEqual({ recorded: "Left 40", shown: ["Left 40"] });
  });
  it("finds the text of a cell that began in an earlier row", () => {
    const spanning = table(row(cell(lines("Left", 10, 80), 2), short), row(short));
    const got = recordAndHalve(document(paragraph("Intro"), spanning, after), 625);
    expect(got).toEqual({ recorded: "Left 40", shown: ["Left 40"] });
  });
  it("finds the row at the top in a table of many rows, also inside a quote", () => {
    const rows = table(...Array.from({ length: 60 }, (_, i) => row(cell([paragraph(`A ${i}`)]), cell([paragraph(`B ${i}`)]))));
    const doc = document(paragraph("Intro"), { type: "blockquote", content: [rows] }, after);
    expect(recordAndHalve(doc, 625)).toEqual({ recorded: "A 30", shown: ["A 30", "B 30"] });
  });
  it("goes on to the text after a table that is above the view, and stays before one that is below it", () => {
    const many = lines("Line", 0, 40);
    expect(recordAndHalve(document(paragraph("Intro"), table(row(tall, short)), ...many), 1725).recorded).toBe("Line 5");
    expect(recordAndHalve(document(paragraph("Intro"), ...many, table(row(tall, short))), 505).recorded).toBe("Line 24");
  });
});

describe("recordPlace where the engine gives no usable rect (W20 repair 2)", () => {
  const HE = "\u05e9\u05dc\u05d5\u05dd";
  const cell = (blocks: JSONContent[]): JSONContent => ({ type: "tableCell", content: blocks });
  const table = (...cells: JSONContent[]): JSONContent => ({ type: "table", content: [{ type: "tableRow", content: cells }] });
  const many = (count: number, text: (i: number) => string) => Array.from({ length: count }, (_, i) => paragraph(text(i)));
  const hebrew = (count: number) => many(count, (i) => `${i} ${HE}`);
  const record = (content: JSONContent[], scrollTop: number, caretIn?: string) => {
    const doc = document(paragraph("Intro"), ...content);
    let caret = 1;
    doc.descendants((node, pos) => { if (caretIn && node.isTextblock && node.textContent === caretIn) caret = pos + node.nodeSize - 1; });
    const { editor, middle } = laidOut(doc, { height: 400, scrollTop, caret });
    const { line, sel } = recordPlace("R", "zero", editor);
    expect(sel).toEqual({ from: caret, to: caret });
    expect(line.y).toBeCloseTo((middle(line.pos) - scrollTop) / 400); // the line's true place, and a number
    // What puts the line back can measure the stored position (A3).
    expect(relativeLine(editor, editor.view.dom.closest<HTMLElement>(".writer-scroll")!, line.pos)).toBe(line.y);
    return { caret, line, text: doc.resolve(line.pos).parent.textContent };
  };

  // Intro is one line: paragraph i runs from 20 + 20 i to 40 + 20 i.
  it("finds the top line among right-to-left paragraphs, in a table and in prose, at every scroll", () => {
    for (const content of [[table(cell(hebrew(80)), cell([paragraph("short")]))], hebrew(80)])
      for (let i = 1; i < 60; i++) expect(record(content, 25 + 20 * i).text).toBe(`${i} ${HE}`);
  });
  it("records the caret's own line at the end of a right-to-left paragraph", () => {
    for (const content of [[table(cell(hebrew(80)), cell([paragraph("short")]))], hebrew(80)]) {
      const got = record(content, 620, `40 ${HE}`);
      expect(got.line).toEqual({ pos: got.caret, y: 0.525 });
    }
  });
  it("steps back over a last letter with a vowel point", () => {
    const pointed = `${HE}\u05b8`;
    const got = record([...many(40, (i) => `Line ${i}`), paragraph(pointed), ...many(40, (i) => `Line ${i}`)], 620, pointed);
    expect(got.line).toEqual({ pos: got.caret, y: 0.525 });
  });
  it("passes over hidden blocks, wherever they are", () => {
    const shown = (i: number) => (i % 4 ? "Hidden" : "Line") + ` ${i}`; // every fourth is drawn
    for (let i = 1; i < 30; i++) expect(record(many(200, shown), 25 + 20 * i).text).toBe(`Line ${4 * i}`);
    const first = [...many(300, (i) => `Hidden ${i}`), ...many(60, (i) => `Line ${i}`)];
    expect(record(first, 225).text).toBe("Line 10");
    const last = [...many(60, (i) => `Line ${i}`), ...many(300, (i) => `Hidden ${i}`)];
    expect(record(last, 225).text).toBe("Line 10");
  });
  it("passes over hidden blocks inside a cell and right after a table", () => {
    const inCell = [paragraph("Hidden a"), ...many(60, (i) => `Line ${i}`), paragraph("Hidden b")];
    const content = [table(cell(inCell), cell([paragraph("Hidden c")])), paragraph("Hidden d"), ...many(30, (i) => `After ${i}`)];
    expect(record(content, 625).text).toBe("Line 30");
  });
  it("takes a caret in a hidden block for one off screen", () => {
    const content = [...many(35, (i) => `Line ${i}`), paragraph("Hidden"), ...many(60, (i) => `Line ${35 + i}`)];
    expect(record(content, 625, "Hidden").text).toBe("Line 30");
  });
  it("stores a number when nothing after the view's top is drawn, and when nothing is drawn at all", () => {
    expect(record([...many(5, (i) => `Line ${i}`), ...many(9, (i) => `Hidden ${i}`)], 300).line.y).toBeCloseTo(-0.45); // where Line 4 ends
    const { editor } = laidOut(document(paragraph("Hidden")), { height: 400, scrollTop: 0 });
    expect(recordPlace("R", "zero", editor).line.y).toBe(0);
  });
});

describe("following a caret the engine gives no rect for (W20 repair 2)", () => {
  /** One step of `followCaret` with the caret at the end of the only paragraph drawn on screen; returns the scroll. */
  function follow(text: string, lineOffset?: number) {
    const doc = document(paragraph("Intro"), ...Array.from({ length: 20 }, () => paragraph("Line")), paragraph(text), paragraph("End"));
    const caret = doc.content.size - 6; // the end of `text`
    const { editor } = laidOut(doc, { height: 400, scrollTop: 300, caret });
    const scroller = editor.view.dom.closest<HTMLElement>(".writer-scroll")!;
    Object.assign(scroller, { clientHeight: 400, scrollHeight: 900, addEventListener: () => {} });
    scroller.getBoundingClientRect = () => ({ top: 100, bottom: 500, height: 400 }) as DOMRect;
    Object.assign(editor.view.dom, { isConnected: true });
    Object.assign(editor.view, { someProp: () => undefined });
    Object.assign(editor.state.selection, { head: caret, eq: () => true });
    expect(doc.resolve(caret).parent.textContent).toBe(text);
    followCaret(editor, { lineOffset, schedule: () => {} });
    return { scrollTop: scroller.scrollTop, visible: visibleLine(editor) };
  }

  it("leaves the view where it is for a caret on screen at a right-to-left end", () => {
    expect(follow("Line").scrollTop).toBe(300);
    expect(follow("\u05e9\u05dc\u05d5\u05dd").scrollTop).toBe(300);
  });
  it("does not move the view for a caret in a hidden block", () => {
    expect(follow("Hidden")).toEqual({ scrollTop: 300, visible: 0.5 });
    expect(follow("Hidden", 0.25).scrollTop).toBe(300);
  });
});
