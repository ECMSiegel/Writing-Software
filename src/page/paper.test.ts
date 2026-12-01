import { describe, expect, it } from "vitest";
import { PAPERS, paperPt, paperPx } from "./paper";

describe("paper sizes", () => {
  it("lists all six sizes with a label", () => {
    expect(Object.keys(PAPERS).sort()).toEqual(["a4", "a5", "b5", "executive", "legal", "letter"]);
    for (const p of Object.values(PAPERS)) expect(p.label.length).toBeGreaterThan(0);
  });
  it("letter and A4 equal the numbers the app used before", () => {
    expect(paperPt("letter")).toEqual({ width: 612, height: 792 });
    expect(paperPt("a4")).toEqual({ width: 595.28, height: 841.89 });
    expect(paperPx("letter")).toEqual({ width: 816, height: 1056 });
    expect(paperPx("a4")).toEqual({ width: 793.7, height: 1122.5 });
  });
  it("legal, A5, B5 and executive have their standard sizes", () => {
    expect(paperPt("legal")).toEqual({ width: 612, height: 1008 });
    expect(paperPt("executive")).toEqual({ width: 522, height: 756 });
    expect(paperPt("a5").width).toBeCloseTo(419.53, 2);
    expect(paperPt("b5").height).toBeCloseTo(708.66, 2);
  });
  it("an unknown id falls back to letter", () => {
    expect(paperPt(undefined)).toEqual({ width: 612, height: 792 });
    expect(paperPx("nope" as never)).toEqual({ width: 816, height: 1056 });
  });
});
