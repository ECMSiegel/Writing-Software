import { describe, expect, it } from "vitest";
import { formatDate, parseDate } from "./text";

describe("parseDate", () => {
  it("accepts yyyy, yyyy-mm and yyyy-mm-dd", () => {
    expect(parseDate("2025")).toEqual({ year: 2025 });
    expect(parseDate("2023-02")).toEqual({ year: 2023, month: 2 });
    expect(parseDate(" 2025-05-06 ")).toEqual({ year: 2025, month: 5, day: 6 });
  });
  it("rejects dates that do not exist", () => {
    for (const bad of ["2025-02-30", "2025-13", "0000-01-01", "0000", "2025-00", "2025-04-31", "abc", "", "2025-5-6", "2025-05-06T10:00"]) expect(parseDate(bad)).toBeNull();
  });
  it("accepts 29 February only in a leap year", () => {
    expect(parseDate("2024-02-29")).toEqual({ year: 2024, month: 2, day: 29 });
    expect(parseDate("2025-02-29")).toBeNull();
  });
});

describe("formatDate", () => {
  it("writes the Chicago form", () => {
    expect(formatDate("2025-05-06")).toBe("May 6, 2025");
    expect(formatDate("2023-02")).toBe("February 2023");
    expect(formatDate("2025")).toBe("2025");
  });
  it("returns the input unchanged when it is not a real date", () => {
    expect(formatDate("2025-02-30")).toBe("2025-02-30");
    expect(formatDate("2025-13")).toBe("2025-13");
    expect(formatDate("0000-01-01")).toBe("0000-01-01");
    expect(formatDate("spring")).toBe("spring");
  });
});
