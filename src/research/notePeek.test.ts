import { describe, expect, it } from "vitest";
import { markerNextToCaret, peekWidth } from "./notePeek";

describe("peekWidth", () => {
  it("is the widest width from 160 to 280 that leaves 16 px each side, else null", () => {
    expect(peekWidth(100)).toBeNull();
    expect(peekWidth(191)).toBeNull();
    expect(peekWidth(192)).toBe(160);
    expect(peekWidth(250)).toBe(218);
    expect(peekWidth(312)).toBe(280);
    expect(peekWidth(600)).toBe(280);
  });
});

describe("markerNextToCaret", () => {
  const markers = [{ id: "a", pos: 5 }, { id: "b", pos: 6 }, { id: "c", pos: 20 }];
  it("finds the marker the caret touches, the one before it first", () => {
    expect(markerNextToCaret(markers, 7)).toBe("b");
    expect(markerNextToCaret(markers, 6)).toBe("a");
    expect(markerNextToCaret(markers, 20)).toBe("c");
    expect(markerNextToCaret(markers, 21)).toBe("c");
  });
  it("is null away from every marker", () => {
    expect(markerNextToCaret(markers, 12)).toBeNull();
    expect(markerNextToCaret([], 3)).toBeNull();
  });
});
