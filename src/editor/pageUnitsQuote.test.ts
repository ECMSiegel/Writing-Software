import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSchema } from "@tiptap/core";
import { collectQuote, quoteSwitch } from "./pageUnitsQuote";
import { documentExtensions } from "./extensions";

const schema = getSchema(documentExtensions());
const p = (t: string) => ({ type: "paragraph", content: [{ type: "text", text: t }] });
const quote = schema.nodeFromJSON({ type: "blockquote", content: [p("one"), p("two"), p("three")] });
const dom = {} as HTMLElement;

let hook: ((unit: HTMLElement, starter: HTMLElement) => any) | undefined;

function run(depth = 0, quoteDom = dom, scale = 1) {
  const calls: { kind: string; offset: number; depth: number }[] = [];
  hook = undefined;
  const api = {
    leaf: (_n: unknown, offset: number, _d: unknown, d: number) => calls.push({ kind: "leaf", offset, depth: d }),
    descend: (_n: unknown, offset: number, _d: unknown, d: number, perLeaf?: (unit: HTMLElement, starter: HTMLElement) => any) => {
      hook = perLeaf;
      calls.push({ kind: "descend", offset, depth: d });
    },
  };
  const handled = collectQuote(quote, 7, quoteDom, depth, { scale } as any, api as any);
  return { handled, calls };
}

describe("collectQuote", () => {
  const saved = { ...quoteSwitch };
  beforeEach(() => {
    quoteSwitch.split = true;
    quoteSwitch.bar = false;
  });
  afterEach(() => {
    Object.assign(quoteSwitch, saved);
  });

  it("leaves the quote as one unit when the switch is off", () => {
    quoteSwitch.split = false;
    const { handled, calls } = run();
    expect(handled).toBe(false);
    expect(calls).toEqual([]);
  });

  it("descends into the quote's children when the switch is on", () => {
    const { handled, calls } = run();
    expect(handled).toBe(true);
    expect(calls).toEqual([{ kind: "descend", offset: 7, depth: 0 }]);
  });

  it("descends from the depth it was given (a quote inside a list item)", () => {
    expect(run(2).calls).toEqual([{ kind: "descend", offset: 7, depth: 2 }]);
  });

  it("gives no per-unit hook while the bar switch is off", () => {
    run();
    expect(hook).toBeUndefined();
  });

  it("measures the bar from rects: the quote's left edge relative to the unit's, relative to the content box a block spacer is drawn in, and its left border", () => {
    quoteSwitch.bar = true;
    // The starter's parent (say a ul) has a 1 px border and 40 px padding; the quote has its 2 px bar.
    const parent = { getBoundingClientRect: () => ({ left: 110 }) } as unknown as HTMLElement;
    vi.stubGlobal("getComputedStyle", (el: unknown) => (el === parent ? { borderLeftWidth: "1px", paddingLeft: "40px" } : { borderLeftWidth: "2px" }));
    const quoteDom = { getBoundingClientRect: () => ({ left: 100 }) } as unknown as HTMLElement;
    const unit = { getBoundingClientRect: () => ({ left: 136 }) } as unknown as HTMLElement;
    const starter = { parentElement: parent } as unknown as HTMLElement;
    run(0, quoteDom, 2);
    // left = (100 - 136) / 2; blockLeft = (100 - 110) / 2 - (1 + 40).
    expect(hook!(unit, starter)).toEqual({ bar: [{ left: -18, width: 2, blockLeft: -46 }] });
    vi.unstubAllGlobals();
  });
});
