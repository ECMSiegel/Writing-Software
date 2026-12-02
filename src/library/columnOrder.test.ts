import { describe, expect, it } from "vitest";
import { moveColumn } from "./columnOrder";

describe("moveColumn", () => {
  it("moves a column one place to the right", () => {
    expect(moveColumn(["A", "B", "C"], ["A", "B", "C"], "A", "B")).toEqual(["B", "A", "C"]);
  });
  it("moves a column past several columns to the right", () => {
    expect(moveColumn(["A", "B", "C", "D"], ["A", "B", "C", "D"], "A", "C")).toEqual(["B", "C", "A", "D"]);
  });
  it("moves a column one place to the left", () => {
    expect(moveColumn(["A", "B", "C"], ["A", "B", "C"], "C", "B")).toEqual(["A", "C", "B"]);
  });
  it("moves a column to the front", () => {
    expect(moveColumn(["A", "B", "C"], ["A", "B", "C"], "C", "A")).toEqual(["C", "A", "B"]);
  });
  it("keeps a saved column this page does not show at its index", () => {
    // "H" is hidden; the visible columns swap around it.
    expect(moveColumn(["A", "H", "B"], ["A", "B"], "A", "B")).toEqual(["B", "H", "A"]);
    expect(moveColumn(["A", "H", "B", "C"], ["A", "B", "C"], "A", "C")).toEqual(["B", "H", "C", "A"]);
  });
  it("does nothing for the same column or an unknown one", () => {
    expect(moveColumn(["A", "B"], ["A", "B"], "A", "A")).toEqual(["A", "B"]);
    expect(moveColumn(["A", "B"], ["A", "B"], "X", "B")).toEqual(["A", "B"]);
  });
});
