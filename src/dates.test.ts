import { describe, expect, it } from "vitest";
import { formatDate } from "./dates";

describe("formatDate", () => {
  it("writes the day as Dec 12, 2026", () => {
    expect(formatDate(new Date(2026, 11, 12, 19, 19, 22))).toBe("Dec 12, 2026");
  });
  it("adds the time without seconds and with a plain space", () => {
    expect(formatDate(new Date(2026, 11, 12, 19, 19, 22), true)).toBe("Dec 12, 2026, 7:19 PM");
    expect(formatDate(new Date(2026, 0, 5, 0, 5), true)).toBe("Jan 5, 2026, 12:05 AM");
  });
  it("returns nothing for an invalid date", () => {
    expect(formatDate(new Date(NaN))).toBe("");
  });
});
