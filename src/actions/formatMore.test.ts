import { describe, expect, it, vi } from "vitest";
import { getAction } from "./registry";
import type { AppContext } from "./context";
import "./defs/formatMore";

// T423: Clear highlight sits beside Clear text colour and takes only the highlight off the text.
describe("format.clearHighlight", () => {
  it("removes the highlight mark and leaves the text colour alone", () => {
    const setMark = vi.fn();
    const run = vi.fn();
    const chain = { focus: () => chain, setMark: (...args: unknown[]) => (setMark(...args), chain), run };
    const ctx = { editor: { chain: () => chain } } as unknown as AppContext;
    getAction("format.clearHighlight")!.run(ctx);
    expect(setMark).toHaveBeenCalledWith("textFormat", { highlight: null });
    expect(setMark).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalled();
  });

  it("is disabled with no editor open", () => {
    const ctx = { editor: null } as unknown as AppContext;
    expect(getAction("format.clearHighlight")!.enabled?.(ctx)).toBe(false);
  });
});
