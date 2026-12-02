import { describe, expect, it } from "vitest";
import { toolbarGroups } from "./registry";

const WAS_TOOLBAR_ORDER = [
  "history", "zoom", "paragraph", "font", "size", "marks", "colour", "align", "link", "insert",
  "lists", "indent", "spacing", "view", "outline", "aids", "setup", "more", "right",
];

describe("toolbarGroups with a saved order", () => {
  const ids = (order: string[], hidden: string[] = []) => toolbarGroups(order, hidden).map((g) => g.id);
  it("puts a group missing from the saved order after its default left neighbour", () => {
    const saved = WAS_TOOLBAR_ORDER.filter((id) => id !== "more" && id !== "colour");
    const result = ids(saved);
    expect(result.indexOf("colour")).toBe(result.indexOf("marks") + 1);
    expect(result.at(-1)).toBe("right");
  });
  it("follows a moved neighbour", () => {
    const saved = ["font", "history", "zoom", "paragraph", "size", "marks", "link", "insert", "lists", "indent",
      "spacing", "view", "outline", "aids", "setup", "right"];
    const result = ids(saved);
    expect(result.indexOf("colour")).toBe(result.indexOf("marks") + 1);
    expect(result.indexOf("align")).toBe(result.indexOf("colour") + 1);
  });
});

describe("Customise toolbar labels", () => {
  it("has a real label for every registered group", async () => {
    const { LABELS } = await import("./CustomiseToolbar");
    for (const g of toolbarGroups()) expect(LABELS[g.id], g.id).toBeTruthy();
  });
});
