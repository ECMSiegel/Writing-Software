import { describe, expect, it } from "vitest";
import { alwaysVisible, overflowOrder, toolbarGroups, toolbarOrder } from "./registry";

// What Writer.tsx held in TOOLBAR_ORDER, OVERFLOW_ORDER and ALWAYS_VISIBLE before the groups moved out.
const WAS_TOOLBAR_ORDER = [
  "history", "zoom", "paragraph", "font", "size", "marks", "colour", "align", "insert",
  "lists", "indent", "spacing", "view", "outline", "aids", "setup", "commentView", "more", "comment",
  "fragments",
];
// T423: the Text colour and Alignment groups fold into More before every older group;
// the Page view toggle (owner decision 2026-12-01 (9)) folds third, before Prose check.
// 0.7.0 (owner default D9): Bold, Italic, Underline and Strikethrough (the marks group) fold last.
const WAS_OVERFLOW_ORDER = [
  "outline", "colour", "align", "view", "aids", "setup", "commentView", "spacing", "indent", "insert", "lists",
  "size", "font", "paragraph", "zoom", "marks",
];

describe("toolbar groups", () => {
  it("sit in the order the bar had, with More before the end groups", () => {
    expect(toolbarOrder()).toEqual(WAS_TOOLBAR_ORDER);
  });
  it("move into More least important first: the Headings group, then colour, align and Page view (T423, T469), the older groups as before, and Bold, Italic, Underline and Strikethrough last (owner default D9)", () => {
    expect(overflowOrder()).toEqual(WAS_OVERFLOW_ORDER);
  });
  it("keep history, Comment and Move to Fragments on the bar", () => {
    expect(alwaysVisible()).toEqual(["history", "comment", "fragments"]);
  });
  it("are collected from src/toolbar/groups, one each, without More", () => {
    const ids = toolbarGroups().map((g) => g.id);
    expect(ids).toEqual(WAS_TOOLBAR_ORDER.filter((id) => id !== "more"));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
