import { describe, expect, it, vi } from "vitest";
import { updateShortcutSet } from "./store";

describe("updateShortcutSet", () => {
  it("refuses a new shortcut held by a formatting default without writing", () => {
    const current = {};
    const write = vi.fn();

    const result = updateShortcutSet(
      {
        type: "change",
        id: "focusMode",
        chord: { key: "b", meta: true },
      },
      current,
      write,
    );

    expect(result.refused).toEqual([
      "focusMode: That shortcut is taken by Bold.",
    ]);
    expect(result.next).toBe(current);
    expect(write).not.toHaveBeenCalled();
  });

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

  it("keeps loading a legacy override that uses a formatting default", () => {
    const write = vi.fn();
    const result = updateShortcutSet(
      {
        type: "replace",
        shortcuts: {
          focusMode: { key: "8", meta: true, shift: true },
        },
      },
      {},
      write,
    );

    expect(result.refused).toEqual([]);
    expect(result.next).toEqual({
      focusMode: { key: "8", meta: true, shift: true },
    });
    expect(write).toHaveBeenCalledWith(result.next);
  });
});
