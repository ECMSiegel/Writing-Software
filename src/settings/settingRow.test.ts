import { describe, expect, it } from "vitest";
import { commitNumber } from "./SettingRow";

// A number row saves when a person is done typing, not on each key: typing 450 into a 260-720
// field passes through 4 and 45, which are below the minimum.
describe("commitNumber", () => {
  it("keeps a typed number that is in range", () => {
    expect(commitNumber("450", 260, 720, 1)).toBe(450);
  });
  it("clamps only when committed", () => {
    expect(commitNumber("4", 260, 720, 1)).toBe(260);
    expect(commitNumber("9000", 260, 720, 1)).toBe(720);
  });
  it("commits nothing for an empty or unreadable box", () => {
    expect(commitNumber("", 260, 720, 1)).toBeNull();
    expect(commitNumber("  ", 260, 720, 1)).toBeNull();
    expect(commitNumber("abc", 260, 720, 1)).toBeNull();
  });
  it("rounds a decimal to the step", () => {
    expect(commitNumber("4.5", 0, 10, 1)).toBe(5);
    expect(commitNumber("4.4", 0, 10, 1)).toBe(4);
    expect(commitNumber("1.23", 0, 2, 0.1)).toBe(1.2);
    expect(commitNumber("0.35", 0, 1, 0.05)).toBe(0.35);
  });
  it("clamps a negative number to the minimum", () => {
    expect(commitNumber("-5", 0, 10, 1)).toBe(0);
    expect(commitNumber("-5", 260, 720, 1)).toBe(260);
  });
});
