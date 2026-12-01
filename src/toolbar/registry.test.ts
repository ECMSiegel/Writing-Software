import { describe, expect, it } from "vitest";
import { alwaysVisible, overflowOrder, toolbarGroups, toolbarOrder } from "./registry";

// What Writer.tsx held in TOOLBAR_ORDER, OVERFLOW_ORDER and ALWAYS_VISIBLE before the groups moved out.
const WAS_TOOLBAR_ORDER = [
  "history", "zoom", "paragraph", "font", "size", "marks", "link", "insert",
  "lists", "indent", "spacing", "view", "aids", "setup", "more", "right",
];
const WAS_OVERFLOW_ORDER = [
  "aids", "setup", "view", "spacing", "indent", "insert", "lists", "link",
  "marks", "size", "font", "paragraph", "zoom",
];

describe("toolbar groups", () => {
  it("sit in the order the bar had, with More before the right-hand group", () => {
    expect(toolbarOrder()).toEqual(WAS_TOOLBAR_ORDER);
  });
  it("move into More in the order they did, least important first", () => {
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
