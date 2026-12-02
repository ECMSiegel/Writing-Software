import { describe, expect, it } from "vitest";
import { getAction } from "./registry";

describe("library.clearFilters", () => {
  it("is declared in the action list, for the Projects page only", () => {
    const action = getAction("library.clearFilters");
    expect(action?.label).toBe("Clear all filters");
    expect(action?.where).toBe("projects");
  });
});
