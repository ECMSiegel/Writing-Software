import { describe, expect, it } from "vitest";
import { documentFontStack, onScreenFace, exportKeywordOptions } from "./documentFont";
import { primaryFamily } from "../fonts/names";

describe("documentFontStack", () => {
  it("sans is Arial, as it prints, and so is anything missing or unsafe", () => {
    expect(documentFontStack("sans")).toBe("Arial, sans-serif");
    expect(documentFontStack(undefined)).toBe("Arial, sans-serif");
    expect(documentFontStack("  ")).toBe("Arial, sans-serif");
    expect(documentFontStack("a;b{")).toBe("Arial, sans-serif");
  });
  it("serif and mono are the faces the exports name", () => {
    expect(documentFontStack("serif")).toBe("Times New Roman, serif");
    expect(documentFontStack("mono")).toBe("Courier New, monospace");
  });
  it("a chosen family is shown, with fallbacks", () => {
    const stack = documentFontStack("Source Sans 3");
    expect(primaryFamily(stack)).toBe("Source Sans 3");
    expect(stack).toBe('"Source Sans 3", system-ui, sans-serif');
  });
});

describe("customTypeface", () => {
  it("returns an installed or added family name as typed", async () => {
    const { customTypeface } = await import("./documentFont");
    expect(customTypeface("Georgia")).toBe("Georgia");
    expect(customTypeface("Source Sans 3")).toBe("Source Sans 3");
  });
  it("is null for the three keywords and for blank values", async () => {
    const { customTypeface } = await import("./documentFont");
    expect(customTypeface("serif")).toBeNull();
    expect(customTypeface("sans")).toBeNull();
    expect(customTypeface("mono")).toBeNull();
    expect(customTypeface(undefined)).toBeNull();
    expect(customTypeface("   ")).toBeNull();
  });
  it("refuses a name that could break out of a style or file", async () => {
    const { customTypeface } = await import("./documentFont");
    expect(customTypeface("Evil; } body { x")).toBeNull();
    expect(customTypeface("Arial url(http://x)")).toBeNull();
    expect(customTypeface("Bad<script>")).toBeNull();
  });
});

describe("onScreenFace", () => {
  it("answers as it did before the page took the Document typeface, so every screenplay is still one", () => {
    expect(onScreenFace({ font: "mono" })).toBe("mono");
    expect(onScreenFace({ font: "serif", screenFont: "mono" })).toBe("mono");
    // And no other project becomes one: Tab goes on indenting here.
    expect(onScreenFace({ font: "mono", screenFont: "serif" })).toBe("serif");
    expect(onScreenFace(undefined)).toBeUndefined();
  });
});

describe("export typeface labels", () => {
  it("name the face each keyword is", () => {
    expect(exportKeywordOptions.map((o) => o.label)).toEqual(["Serif (Times New Roman)", "Sans (Arial)", "Mono (Courier New)"]);
  });
});
