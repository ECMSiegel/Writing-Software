import { describe, expect, it } from "vitest";
import { ZOOM_STEPS, drawScale, fitPercent, livePages, nextZoom, scaleFor } from "./viewerMath";

describe("viewerMath", () => {
  it("lists the zoom steps", () => {
    expect(ZOOM_STEPS).toEqual([50, 75, 100, 125, 150, 200, 300]);
  });

  it("moves to the next zoom step", () => {
    expect(nextZoom(100, 1)).toBe(125);
    expect(nextZoom(300, 1)).toBe(300);
    expect(nextZoom(100, -1)).toBe(75);
    expect(nextZoom(50, -1)).toBe(50);
  });

  it("goes to the next step above or below a value between steps", () => {
    expect(nextZoom(110, 1)).toBe(125);
    expect(nextZoom(110, -1)).toBe(100);
    expect(nextZoom(40, 1)).toBe(50);
    expect(nextZoom(400, -1)).toBe(300);
  });

  it("fits a page to the container width, rounded down and clamped", () => {
    expect(fitPercent(816, 612)).toBe(100);
    expect(fitPercent(900, 612)).toBe(110);
    expect(fitPercent(300, 612)).toBe(50);
    expect(fitPercent(5000, 612)).toBe(300);
  });

  it("turns a percent into a PDF.js scale", () => {
    expect(scaleFor(100)).toBeCloseTo(1.3333, 4);
    expect(scaleFor(50)).toBeCloseTo(0.6667, 4);
  });

  it("keeps the pages near the nearest one", () => {
    expect(livePages(10, 100)).toEqual([7, 8, 9, 10, 11, 12, 13]);
    expect(livePages(0, 3)).toEqual([0, 1, 2]);
    expect(livePages(99, 100)).toEqual([96, 97, 98, 99]);
    expect(livePages(0, 0)).toEqual([]);
  });

  it("caps the draw scale by the screen and by 16 million pixels", () => {
    expect(drawScale(816, 1056, 3)).toBe(2);
    expect(drawScale(816, 1056, 1)).toBe(1);
    const big = drawScale(3000, 4000, 2);
    expect(big).toBeLessThan(2);
    expect(3000 * 4000 * big * big).toBeLessThanOrEqual(16_000_000);
  });
});
