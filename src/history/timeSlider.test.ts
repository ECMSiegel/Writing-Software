import { describe, expect, it } from "vitest";
import { nearestVersion } from "./TimeSlider";

const v = (id: string, createdAt: string) => ({ id, name: id, createdAt });
const list = [v("a", "2026-01-01T10:00:00Z"), v("b", "2026-01-01T11:00:00Z"), v("c", "2026-01-01T15:00:00Z")];

describe("nearestVersion", () => {
  it("picks the closest save in time", () => {
    expect(nearestVersion(list, "2026-01-01T10:20:00Z").id).toBe("a");
    expect(nearestVersion(list, "2026-01-01T10:40:00Z").id).toBe("b");
    expect(nearestVersion(list, new Date("2026-01-01T14:00:00Z")).id).toBe("c");
  });
  it("clamps outside the range and works with one save", () => {
    expect(nearestVersion(list, "2025-01-01T00:00:00Z").id).toBe("a");
    expect(nearestVersion(list, "2030-01-01T00:00:00Z").id).toBe("c");
    expect(nearestVersion([list[1]], 0).id).toBe("b");
  });
});

import { indexFromPointer, oldestFirst, stepIndex } from "./TimeSlider";

describe("oldestFirst", () => {
  it("keeps saves made within one second in the order they were made", () => {
    // As the stores list them: newest first, in whole seconds.
    const saves = [v("4", "2026-01-01T10:00:01Z"), v("3", "2026-01-01T10:00:00Z"), v("2", "2026-01-01T10:00:00Z"), v("1", "2026-01-01T10:00:00Z")];
    expect(oldestFirst(saves).map((s) => s.id)).toEqual(["1", "2", "3", "4"]);
    expect(saves.map((s) => s.id)).toEqual(["4", "3", "2", "1"]);
  });
});

describe("indexFromPointer", () => {
  it("snaps to the nearest save across the rail", () => {
    // rail from x=100, 400 wide, 5 saves: one every 100
    expect(indexFromPointer(100, 100, 400, 5)).toBe(0);
    expect(indexFromPointer(140, 100, 400, 5)).toBe(0);
    expect(indexFromPointer(160, 100, 400, 5)).toBe(1);
    expect(indexFromPointer(300, 100, 400, 5)).toBe(2);
    expect(indexFromPointer(500, 100, 400, 5)).toBe(4);
  });
  it("clamps outside the rail and copes with one save or no width", () => {
    expect(indexFromPointer(-50, 100, 400, 5)).toBe(0);
    expect(indexFromPointer(900, 100, 400, 5)).toBe(4);
    expect(indexFromPointer(300, 100, 400, 1)).toBe(0);
    expect(indexFromPointer(300, 100, 0, 5)).toBe(0);
  });
});

describe("stepIndex", () => {
  it("steps one save with the arrow keys and clamps", () => {
    expect(stepIndex(3, "ArrowLeft", 10)).toBe(2);
    expect(stepIndex(3, "ArrowDown", 10)).toBe(2);
    expect(stepIndex(3, "ArrowRight", 10)).toBe(4);
    expect(stepIndex(3, "ArrowUp", 10)).toBe(4);
    expect(stepIndex(0, "ArrowLeft", 10)).toBe(0);
    expect(stepIndex(9, "ArrowRight", 10)).toBe(9);
  });
  it("jumps to the ends and by five", () => {
    expect(stepIndex(4, "Home", 10)).toBe(0);
    expect(stepIndex(4, "End", 10)).toBe(9);
    expect(stepIndex(7, "PageDown", 10)).toBe(2);
    expect(stepIndex(7, "PageUp", 10)).toBe(9);
    expect(stepIndex(2, "PageDown", 10)).toBe(0);
  });
  it("returns null for other keys", () => {
    expect(stepIndex(3, "a", 10)).toBeNull();
  });
});
