import { describe, expect, it } from "vitest";
import { alwaysVisible, overflowOrder, toolbarGroups, toolbarOrder } from "./registry";

// What Writer.tsx held in TOOLBAR_ORDER, OVERFLOW_ORDER and ALWAYS_VISIBLE before the groups moved out.
const WAS_TOOLBAR_ORDER = [
  "history", "zoom", "paragraph", "font", "size", "marks", "colour", "align", "link", "insert",
  "lists", "indent", "spacing", "view", "outline", "aids", "setup", "more", "right",
];
// T423: the Text colour and Alignment groups fold into More before every older group;
// the Page view toggle (owner decision 2026-12-01 (9)) folds third, before Prose check.
const WAS_OVERFLOW_ORDER = [
  "outline", "colour", "align", "view", "aids", "setup", "spacing", "indent", "insert", "lists", "link",
  "marks", "size", "font", "paragraph", "zoom",
];

describe("toolbar groups", () => {
  it("sit in the order the bar had, with More before the right-hand group", () => {
    expect(toolbarOrder()).toEqual(WAS_TOOLBAR_ORDER);
  });
  it("move into More least important first: colour, align, then Page view before the rest (T423, T469); the Headings group, new in MY25, folds before all of them", () => {
    expect(overflowOrder()).toEqual(WAS_OVERFLOW_ORDER);
  });
  it("keep history and the right-hand group on the bar", () => {
    expect(alwaysVisible()).toEqual(["history", "right"]);
  });
  it("are collected from src/toolbar/groups, one each, without More", () => {
    const ids = toolbarGroups().map((g) => g.id);
    expect(ids).toEqual(WAS_TOOLBAR_ORDER.filter((id) => id !== "more"));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
