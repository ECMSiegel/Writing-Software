import { describe, expect, it } from "vitest";
import { lineMove, rovingMove } from "./rovingList";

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

describe("lineMove", () => {
  it("ArrowRight and ArrowLeft move one stop along the line", () => {
    expect(lineMove("ArrowRight", 0, 4)).toBe(1);
    expect(lineMove("ArrowRight", 2, 4)).toBe(3);
    expect(lineMove("ArrowLeft", 3, 4)).toBe(2);
    expect(lineMove("ArrowLeft", 1, 4)).toBe(0);
  });

  it("stops at both ends: no wrap", () => {
    expect(lineMove("ArrowRight", 3, 4)).toBeNull();
    expect(lineMove("ArrowLeft", 0, 4)).toBeNull();
  });

  it("Home and End go to the first and last stop", () => {
    expect(lineMove("Home", 3, 4)).toBe(0);
    expect(lineMove("End", 0, 4)).toBe(3);
  });

  it("a line of one: the arrows do nothing, Home and End stay on it", () => {
    expect(lineMove("ArrowRight", 0, 1)).toBeNull();
    expect(lineMove("ArrowLeft", 0, 1)).toBeNull();
    expect(lineMove("Home", 0, 1)).toBe(0);
    expect(lineMove("End", 0, 1)).toBe(0);
  });

  it("Up, Down and any other key are not the line's", () => {
    expect(lineMove("ArrowDown", 1, 4)).toBeNull();
    expect(lineMove("ArrowUp", 1, 4)).toBeNull();
    expect(lineMove("Enter", 1, 4)).toBeNull();
    expect(lineMove("Tab", 1, 4)).toBeNull();
  });
});
