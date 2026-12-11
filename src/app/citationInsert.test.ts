import { describe, expect, it } from "vitest";
import { citationPlacement } from "./citationInsert";

describe("citationPlacement", () => {
  it("goes before a full stop, with a space when a word comes before it", () => {
    expect(citationPlacement("Tide pools matter.", () => "r")).toEqual({ back: 1, space: true });
    expect(citationPlacement("a, b;", () => "b")).toEqual({ back: 1, space: true });
    expect(citationPlacement("note:", () => "e")).toEqual({ back: 1, space: true });
  });
  it("adds no space after one that is already there, or at the start of a block", () => {
    expect(citationPlacement("Tide pools matter .", () => " ")).toEqual({ back: 1, space: false });
    expect(citationPlacement(".", () => "")).toEqual({ back: 1, space: false });
  });
  it("adds a space after another citation mark", () => {
    expect(citationPlacement(".", () => "￼")).toEqual({ back: 1, space: true });
  });
  it("does nothing special elsewhere", () => {
    expect(citationPlacement("Tide pools matter", () => "x")).toEqual({ back: 0, space: false });
    expect(citationPlacement("said it? ", () => "x")).toEqual({ back: 0, space: false });
    expect(citationPlacement("really?", () => "x")).toEqual({ back: 0, space: false });
  });
});
