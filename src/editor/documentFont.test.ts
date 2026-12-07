import { describe, expect, it } from "vitest";
import { documentFontStack, onScreenFace, exportKeywordOptions } from "./documentFont";
import { primaryFamily } from "../fonts/names";

describe("documentFontStack", () => {
  it("sans follows the interface font", () => {
    const stack = documentFontStack("sans", '"Avenir Next", -apple-system, sans-serif');
    expect(primaryFamily(stack)).toBe("Avenir Next");
    expect(stack.startsWith('"Avenir Next"')).toBe(true);
  });
  it("sans with a bare family name still gets fallbacks", () => {
    const stack = documentFontStack("sans", "Source Sans 3");
    expect(primaryFamily(stack)).toBe("Source Sans 3");
    expect(stack).toMatch(/sans-serif$/);
  });
  it("sans with an empty interface font falls back to the System font", () => {
    expect(primaryFamily(documentFontStack("sans", ""))).toBe("-apple-system");
    expect(primaryFamily(documentFontStack(undefined, "  "))).toBe("-apple-system");
  });
  it("serif and mono do not change", () => {
    expect(documentFontStack("serif", "Verdana, sans-serif")).toBe("Times New Roman, serif");
    expect(documentFontStack("mono", "Verdana, sans-serif")).toBe("Courier New, monospace");
  });
});

describe("documentFontStack with an on-screen font (MY30b)", () => {
  it("is unchanged when no on-screen font is set", () => {
    expect(documentFontStack("serif", "Verdana", undefined)).toBe(documentFontStack("serif", "Verdana"));
    expect(documentFontStack("sans", "Verdana", "")).toBe(documentFontStack("sans", "Verdana"));
  });
  it("uses a chosen family, with fallbacks", () => {
    const stack = documentFontStack("serif", "Verdana", "Source Sans 3");
    expect(primaryFamily(stack)).toBe("Source Sans 3");
    expect(stack).toMatch(/sans-serif$/);
  });
  it("a keyword on screen wins over the stored font", () => {
    expect(documentFontStack("sans", "Verdana", "serif")).toBe("Times New Roman, serif");
    expect(documentFontStack("serif", "Verdana", "mono")).toBe("Courier New, monospace");
    expect(primaryFamily(documentFontStack("serif", "Verdana", "sans"))).toBe("Verdana");
  });
  it("an unsafe name is ignored", () => {
    expect(documentFontStack("serif", "Verdana", "a;b{")).toBe("Times New Roman, serif");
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

describe("onScreenFace (MY30b repair)", () => {
  it("is the on-screen font when set, else the stored font", () => {
    expect(onScreenFace({ font: "mono" })).toBe("mono");
    expect(onScreenFace({ font: "serif", screenFont: "mono" })).toBe("mono");
    // Only the export font moved away from Courier: the editor, and so the screenplay tools, still follow screen.
    expect(onScreenFace({ font: "serif", screenFont: "mono" }) === "mono").toBe(true);
    expect(onScreenFace({ font: "mono", screenFont: "serif" })).toBe("serif");
    expect(onScreenFace(undefined)).toBeUndefined();
  });
});

describe("export typeface labels", () => {
  it("say what sans really is in Word and the PDF", () => {
    expect(exportKeywordOptions.find((o) => o.value === "sans")!.label).toBe("Sans (Arial in Word, Noto Sans in PDF)");
  });
});
