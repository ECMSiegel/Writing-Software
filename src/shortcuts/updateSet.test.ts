import { describe, expect, it, vi } from "vitest";
import { updateShortcutSet } from "./store";

describe("updateShortcutSet", () => {
  it("allows Cmd+B after Bold has been moved to Shift+Cmd+G", () => {
    const movedBold = updateShortcutSet(
      {
        type: "change",
        id: "bold",
        chord: { key: "g", meta: true, shift: true },
      },
      {},
      vi.fn(),
    );
    expect(movedBold.refused).toEqual([]);

    const write = vi.fn();
    const result = updateShortcutSet(
      {
        type: "change",
        id: "focusMode",
        chord: { key: "b", meta: true },
      },
      movedBold.next,
      write,
    );

    expect(result.refused).toEqual([]);
    expect(result.next).toEqual({
      bold: { key: "g", meta: true, shift: true },
      focusMode: { key: "b", meta: true },
    });
    expect(write).toHaveBeenCalledWith(result.next);
  });
});
