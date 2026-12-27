import { it, expect } from "vitest";
import { safeFontFamily, safeFontSize } from "./fontValues";

it("blanks a value that could leave its style declaration and keeps real ones", () => {
  expect(safeFontFamily("x; color: red")).toBeNull();
  expect(safeFontFamily("a url(x)")).toBeNull();
  expect(safeFontFamily("   ")).toBeNull();
  expect(safeFontFamily(3)).toBeNull();
  expect(safeFontFamily('"Calibri (Body)", serif')).toBe('"Calibri (Body)", serif');
  expect(safeFontSize("12pt'x")).toBeNull();
  expect(safeFontSize("1.2em")).toBe("1.2em");
});
