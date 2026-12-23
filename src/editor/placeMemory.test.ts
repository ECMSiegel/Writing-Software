import { afterEach, describe, expect, it, vi } from "vitest";
import { capturePlace, placeMemory, type Place } from "./placeMemory";

const place = (pos: number): Place => ({
  sel: { from: pos, to: pos },
  line: { pos, y: 0.25 },
  content: { type: "doc" },
  atTop: false,
});

describe("placeMemory (W20)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("has no place for a section never opened", () => {
    expect(placeMemory.get("P", "never")).toBeUndefined();
    expect(capturePlace("P", "never")).toBeNull();
  });
  it("gives back the last place set", () => {
    placeMemory.set("P", "a", place(3));
    placeMemory.set("P", "a", place(7));
    expect(placeMemory.get("P", "a")).toEqual(place(7));
    expect(capturePlace("P", "a")).toEqual(place(7));
  });
  it("keeps two projects with the same entry id apart", () => {
    placeMemory.set("one", "same", place(1));
    placeMemory.set("two", "same", place(2));
    expect(capturePlace("one", "same")).toEqual(place(1));
    expect(capturePlace("two", "same")).toEqual(place(2));
  });
  it("writes nothing to storage", () => {
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { setItem, getItem: () => null, removeItem: () => {} });
    placeMemory.set("P", "b", place(4));
    placeMemory.get("P", "b");
    capturePlace("P", "b");
    expect(setItem).not.toHaveBeenCalled();
  });
});
