import { expect, it } from "vitest";
import { tableWidth } from "./tables";

it("Word table width uses the left and right export margins", () => {
  // Letter: 612 pt less 3 in of side margins is 396 pt, 7920 twips.
  expect(tableWidth("letter", 2, 1)).toBe(7920);
  expect(tableWidth("letter", 1, 1)).toBe(9360);
});
