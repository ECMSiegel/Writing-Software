import { describe, expect, it } from "vitest";
import { pageAtMiddle } from "./currentPage";

// A Letter sheet 1056 px tall with a 44 px gap below it (pitch 1100), seen through a view 700 px tall:
// the view's middle is 350 px below its top.
const PITCH = 1100;
const VIEW = 700;

describe("pageAtMiddle", () => {
  it("at the top of the document reads page 1", () => {
    expect(pageAtMiddle(0, VIEW, PITCH, 3)).toBe(1);
    expect(pageAtMiddle(-40, VIEW, PITCH, 3)).toBe(1);
  });

  it("reads page 2 once page 2's sheet is under the middle, while page 1 is still in view", () => {
    expect(pageAtMiddle(PITCH - VIEW / 2 + 8, VIEW, PITCH, 3)).toBe(2);
    expect(pageAtMiddle(PITCH + 528 - VIEW / 2, VIEW, PITCH, 3)).toBe(2);
  });

  it("counts a point in the gap between sheets as the page above", () => {
    expect(pageAtMiddle(1056 + 20 - VIEW / 2, VIEW, PITCH, 3)).toBe(1);
    expect(pageAtMiddle(PITCH - 1 - VIEW / 2, VIEW, PITCH, 3)).toBe(1);
  });

  it("never reads past the last page", () => {
    expect(pageAtMiddle(5000, VIEW, PITCH, 3)).toBe(3);
  });

  it("with one page always reads 1", () => {
    expect(pageAtMiddle(2000, VIEW, PITCH, 1)).toBe(1);
    expect(pageAtMiddle(0, VIEW, PITCH, 0)).toBe(1);
  });
});
