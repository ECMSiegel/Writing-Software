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
});
