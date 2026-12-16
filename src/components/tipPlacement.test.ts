import { describe, expect, it } from "vitest";
import { addDescribedBy, placeTip, removeDescribedBy, tipAnchor, tipOwner, tipWanted } from "./tipPlacement";

// A stand-in element: `contains` walks the stub's own parent links, as the DOM's does.
type Stub = { parentElement: Stub | null; contains: (other: Stub | null) => boolean };
function el(parent: Stub | null = null): Stub {
  const self: Stub = {
    parentElement: parent,
    contains: (other) => {
      for (let e = other; e; e = e.parentElement) if (e === self) return true;
      return false;
    },
  };
  return self;
}
const owner = (focused: Stub | null, child: Stub, rowFocus: boolean) =>
  tipOwner(focused as unknown as Element, child as unknown as Element, rowFocus) as unknown as Stub | null;

describe("tipWanted", () => {
  it("wants a tip when always is set, or when the text is cut by more than a pixel", () => {
    expect(tipWanted(true, 100, 100)).toBe(true);
    expect(tipWanted(false, 102, 100)).toBe(true);
    expect(tipWanted(false, 101, 100)).toBe(false);
    expect(tipWanted(false, 80, 100)).toBe(false);
  });
});

describe("placeTip", () => {
  const view = { width: 1240, height: 840 };
  it("goes below the anchor, start-aligned", () => {
    expect(placeTip({ left: 100, top: 10, bottom: 42, width: 200 }, { width: 320, height: 40 }, view, 4)).toEqual({ left: 100, top: 46 });
  });
  it("goes above when a two-sentence tip is taller than the room below and fits above", () => {
    expect(placeTip({ left: 100, top: 700, bottom: 732, width: 200 }, { width: 320, height: 150 }, view, 4)).toEqual({ left: 100, top: 546 });
  });
  it("stays below when it fits neither way", () => {
    expect(placeTip({ left: 100, top: 60, bottom: 92, width: 200 }, { width: 320, height: 800 }, view, 4).top).toBe(96);
  });
  it("clamps its left edge inside the window", () => {
    expect(placeTip({ left: 1100, top: 10, bottom: 42, width: 130 }, { width: 320, height: 40 }, view, 4).left).toBe(1240 - 320 - 4);
    expect(placeTip({ left: -50, top: 10, bottom: 42, width: 130 }, { width: 320, height: 40 }, view, 4).left).toBe(4);
  });
});

describe("tipAnchor", () => {
  const name = { left: 100, top: 200, bottom: 228, width: 180 };
  it("is the child itself without a row", () => {
    expect(tipAnchor(name, null)).toEqual(name);
  });
  it("with rowFocus spans the whole row, so a tip below it clears a tall control beside or under the name", () => {
    const anchor = tipAnchor(name, { top: 196, bottom: 440 });
    expect(anchor).toEqual({ left: 100, top: 196, bottom: 440, width: 180 });
    expect(placeTip(anchor, { width: 320, height: 60 }, { width: 1240, height: 840 }, 4).top).toBe(444);
  });
});

describe("tipOwner", () => {
  it("is the focused element when it is the child", () => {
    const row = el();
    const child = el(row);
    expect(owner(child, child, false)).toBe(child);
  });
  it("is a checkbox inside a label child, never the label", () => {
    const row = el();
    const label = el(row);
    const checkbox = el(label);
    expect(owner(checkbox, label, false)).toBe(checkbox);
  });
  it("is a sibling control in the child's row only with rowFocus", () => {
    const row = el();
    const child = el(row);
    const control = el(row);
    expect(owner(control, child, true)).toBe(control);
    expect(owner(control, child, false)).toBeNull();
  });
  it("is none when nothing or something elsewhere has focus", () => {
    const row = el();
    const child = el(row);
    expect(owner(null, child, true)).toBeNull();
    expect(owner(el(), child, true)).toBeNull();
  });
});

describe("addDescribedBy / removeDescribedBy", () => {
  it("adds after the ids already there and removes only its own", () => {
    expect(addDescribedBy("extra-id", "tip-1")).toBe("extra-id tip-1");
    expect(removeDescribedBy("extra-id tip-1", "tip-1")).toBe("extra-id");
  });
  it("adds once when called twice", () => {
    expect(addDescribedBy(addDescribedBy("a", "tip-1"), "tip-1")).toBe("a tip-1");
  });
  it("starts from empty and leaves null when nothing is left", () => {
    expect(addDescribedBy(null, "tip-1")).toBe("tip-1");
    expect(addDescribedBy("", "tip-1")).toBe("tip-1");
    expect(removeDescribedBy("tip-1", "tip-1")).toBeNull();
    expect(removeDescribedBy(null, "tip-1")).toBeNull();
  });
});
