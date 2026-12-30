import { describe, expect, it } from "vitest";
import { configuredAlwaysVisible, configuredOverflowOrder, configuredToolbarOrder, defaultToolbarOrder } from "./registry";

const THE_ORDER = [
  "history", "zoom", "paragraph", "font", "size", "marks", "colour", "align", "spacing", "insert",
  "lists", "indent", "outline", "aids", "commentView", "more", "comment",
  "fragments",
];
// Owner default D9: the marks group folds into More last.
const WAS_OVERFLOW_ORDER = [
  "outline", "colour", "align", "aids", "commentView", "spacing", "indent", "insert", "lists",
  "size", "font", "paragraph", "zoom", "marks",
];

// Every group, the optional Comment view too, as they stand before the writer moves any.
const ALL = () => [defaultToolbarOrder(), ["commentView"]] as const;

describe("toolbar groups", () => {
  it("sit in the order the owner chose (30 Dec 2026), Spacing after Alignment, with More before the end groups", () => {
    expect(configuredToolbarOrder(...ALL())).toEqual(THE_ORDER);
  });
  it("move into More least important first: the Headings group, then colour and align (T423), the older groups as before, and Bold, Italic, Underline and Strikethrough last (owner default D9)", () => {
    expect(configuredOverflowOrder(...ALL())).toEqual(WAS_OVERFLOW_ORDER);
  });
  it("keep history, Comment and Move to Fragments on the bar", () => {
    expect(configuredAlwaysVisible(...ALL())).toEqual(["history", "comment", "fragments"]);
  });
});
