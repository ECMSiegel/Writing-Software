import { describe, expect, it } from "vitest";
import { rovingMove } from "./rovingList";

describe("rovingMove", () => {
  const stops = [3, 2, 1];

  it("moves down and up between rows at stop zero", () => {
    expect(rovingMove("ArrowDown", { row: 0, stop: 2 }, stops)).toEqual({ row: 1, stop: 0 });
    expect(rovingMove("ArrowUp", { row: 2, stop: 0 }, stops)).toEqual({ row: 1, stop: 0 });
  });

  it("stops at the first and last row", () => {
    expect(rovingMove("ArrowUp", { row: 0, stop: 0 }, stops)).toBeNull();
    expect(rovingMove("ArrowDown", { row: 2, stop: 0 }, stops)).toBeNull();
  });

  it("Home and End reach the first and last row at stop zero", () => {
    expect(rovingMove("Home", { row: 2, stop: 0 }, stops)).toEqual({ row: 0, stop: 0 });
    expect(rovingMove("End", { row: 0, stop: 2 }, stops)).toEqual({ row: 2, stop: 0 });
  });

  it("moves right across the stops in one row", () => {
    expect(rovingMove("ArrowRight", { row: 1, stop: 0 }, stops)).toEqual({ row: 1, stop: 1 });
    expect(rovingMove("ArrowRight", { row: 1, stop: 1 }, stops)).toBeNull();
  });

  it("moves left within a row and stops at stop zero", () => {
    expect(rovingMove("ArrowLeft", { row: 0, stop: 2 }, stops)).toEqual({ row: 0, stop: 1 });
    expect(rovingMove("ArrowLeft", { row: 0, stop: 0 }, stops)).toBeNull();
  });

  it("handles one-stop rows, one-row lists, and unknown keys", () => {
    expect(rovingMove("ArrowRight", { row: 2, stop: 0 }, stops)).toBeNull();
    expect(rovingMove("ArrowDown", { row: 0, stop: 0 }, [2])).toBeNull();
    expect(rovingMove("Escape", { row: 0, stop: 0 }, stops)).toBeNull();
  });
});
