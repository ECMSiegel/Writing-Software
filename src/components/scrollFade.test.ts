import { describe, expect, it } from "vitest";
import { scrollEdges, scrollEdgesX } from "./scrollFade";

describe("scrollEdges", () => {
  it("has no edge when nothing scrolls", () => {
    expect(scrollEdges(0, 300, 300)).toEqual({ top: false, bottom: false });
  });
  it("shows only the bottom edge at the top of a long view", () => {
    expect(scrollEdges(0, 300, 900)).toEqual({ top: false, bottom: true });
  });
  it("shows both edges mid-way", () => {
    expect(scrollEdges(200, 300, 900)).toEqual({ top: true, bottom: true });
  });
  it("shows only the top edge at the end, with sub-pixel slack", () => {
    expect(scrollEdges(600, 300, 900)).toEqual({ top: true, bottom: false });
    expect(scrollEdges(599.5, 300, 900)).toEqual({ top: true, bottom: false });
    expect(scrollEdges(0.5, 300, 300)).toEqual({ top: false, bottom: false });
  });
});

describe("scrollEdgesX", () => {
  it("has no edge when the strip fits", () => {
    expect(scrollEdgesX(0, 438, 438)).toEqual({ left: false, right: false });
  });
  it("shows only the right edge at the start of a cut strip", () => {
    expect(scrollEdgesX(0, 438, 520)).toEqual({ left: false, right: true });
  });
  it("shows only the left edge at the end, with sub-pixel slack", () => {
    expect(scrollEdgesX(82, 438, 520)).toEqual({ left: true, right: false });
    expect(scrollEdgesX(0.5, 438, 520)).toEqual({ left: false, right: true });
  });
});
