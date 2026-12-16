import { describe, expect, it } from "vitest";
import { paneTitleParts } from "./paneTitle";

describe("paneTitleParts", () => {
  it("keeps the last word when two titles differ only there", () => {
    const a = "The committee's report on housing";
    const b = "The committee's report on transport";
    expect(paneTitleParts(a, [b])).toEqual({ head: "The committee's report on ", tail: "housing" });
    expect(paneTitleParts(b, [a])).toEqual({ head: "The committee's report on ", tail: "transport" });
  });

  it("gives no tail when the titles differ in the first word", () => {
    expect(paneTitleParts("Introduction", ["Conclusion"])).toEqual({ head: "Introduction", tail: "" });
    expect(paneTitleParts("Plan for the spring", ["Report for the spring"])).toEqual({ head: "Plan for the spring", tail: "" });
  });

  it("gives no tail for identical titles", () => {
    expect(paneTitleParts("Same title here", ["Same title here"])).toEqual({ head: "Same title here", tail: "" });
  });

  it("compares with the most similar of three titles", () => {
    const own = "Chapter two: the harbour at night";
    const others = ["Introduction", "Chapter two: the harbour by day"];
    expect(paneTitleParts(own, others)).toEqual({ head: "Chapter two: the harbour ", tail: "at night" });
  });

  it("gives no tail for a one-word title and for no other titles", () => {
    expect(paneTitleParts("Alpha", ["Alpha beta"])).toEqual({ head: "Alpha", tail: "" });
    expect(paneTitleParts("Alpha", ["Beta"])).toEqual({ head: "Alpha", tail: "" });
    expect(paneTitleParts("A long title", [])).toEqual({ head: "A long title", tail: "" });
  });

  it("keeps the words after the differing word in the tail, so the text order is kept", () => {
    const parts = paneTitleParts("Notes on housing in 1990", ["Notes on transport in 1990"]);
    expect(parts.head + parts.tail).toBe("Notes on housing in 1990");
    expect(parts.tail.startsWith("housing")).toBe(true);
  });
});
