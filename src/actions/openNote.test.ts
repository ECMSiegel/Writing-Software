import { describe, expect, it, vi } from "vitest";
import type { AppContext } from "./context";
import { getAction } from "./registry";

// A stand-in editor: one paragraph of text, a footnote number at position 5 (it is one position wide).
function fakeEditor(caret: number) {
  const click = vi.fn();
  const dom = { querySelector: (selector: string) => (selector === '[data-footnote-id="n1"]' ? { click } : null) };
  const nodes = [{ node: { type: { name: "text" }, attrs: {} }, pos: 0 }, { node: { type: { name: "footnoteReference" }, attrs: { id: "n1" } }, pos: 5 }];
  const editor = {
    state: {
      selection: { from: caret },
      doc: { descendants: (fn: (n: unknown, p: number) => void) => nodes.forEach((n) => fn(n.node, n.pos)) },
    },
    view: { dom },
  };
  return { ctx: { editor } as unknown as AppContext, click };
}

describe("research.openNote", () => {
  const action = getAction("research.openNote")!;

  it("is registered as Open note at caret, with no default key", () => {
    expect(action.label).toBe("Open note at caret");
    expect(action.group).toBe("Go");
    expect(action.defaultChord).toBeUndefined();
  });

  it("is disabled with no editor and when no footnote number is next to the caret", () => {
    expect(action.enabled!({ editor: null } as unknown as AppContext)).toBe(false);
    expect(action.enabled!(fakeEditor(2).ctx)).toBe(false);
  });

  it("is enabled right after or right before a footnote number, and run clicks it", () => {
    for (const caret of [5, 6]) {
      const { ctx, click } = fakeEditor(caret);
      expect(action.enabled!(ctx)).toBe(true);
      void action.run(ctx);
      expect(click).toHaveBeenCalledTimes(1);
    }
  });
});
