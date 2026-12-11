import { describe, expect, it } from "vitest";
import { indexForLabel, labelFor, pageCaption, usableLabels } from "./pageLabels";

describe("usableLabels", () => {
  it("returns null for no labels", () => {
    expect(usableLabels(null, 3)).toBeNull();
  });
  it("returns null when more than half are empty", () => {
    expect(usableLabels(["", "", "x", ""], 4)).toBeNull();
  });
  it("returns null when more than half are the same", () => {
    expect(usableLabels(["1", "1", "1", "2"], 4)).toBeNull();
  });
  it("keeps good labels", () => {
    const labels = ["i", "ii", "iii", "iv", "201", "202"];
    expect(usableLabels(labels, 6)).toBe(labels);
  });
  it("returns null when the label list does not fit the page count", () => {
    expect(usableLabels(["a", "b"], 5)).toBeNull();
  });
});

describe("labelFor", () => {
  it("uses the label, or index plus one when there is none", () => {
    expect(labelFor(["i", "ii"], 1)).toBe("ii");
    expect(labelFor(null, 4)).toBe("5");
    expect(labelFor(["i", ""], 1)).toBe("2");
    expect(labelFor(["i"], 7)).toBe("8");
  });
});

describe("indexForLabel", () => {
  const labels = ["i", "ii", "iii", "iv", "201", "202"];
  it("matches a label first, ignoring case", () => {
    expect(indexForLabel(labels, "IV")).toBe(3);
    expect(indexForLabel(labels, "201")).toBe(4);
    expect(indexForLabel(labels, " iv ")).toBe(3);
  });
  it("reads a plain number as index plus one when no label has it", () => {
    expect(indexForLabel(labels, "2")).toBe(1);
    expect(indexForLabel(null, "14")).toBe(13);
  });
  it("gives null for nothing it can place", () => {
    expect(indexForLabel(labels, "")).toBeNull();
    expect(indexForLabel(labels, "xx")).toBeNull();
    expect(indexForLabel(labels, "99")).toBeNull();
    expect(indexForLabel(null, "0")).toBeNull();
  });
});

describe("pageCaption", () => {
  it("shows the label alone when it equals the page number, else both", () => {
    expect(pageCaption(["i", "ii", "iii", "iv", "201"], 3)).toBe("iv");
    expect(pageCaption(["i", "ii", "iii", "iv", "201"], 4)).toBe("201 (PDF page 5)");
    expect(pageCaption(null, 4)).toBe("5");
  });
});
