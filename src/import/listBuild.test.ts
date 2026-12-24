import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { buildNestedList, type ListItemAcc } from "./listBuild";

const item = (text: string, ilvl: number, kind: ListItemAcc["kind"] = "ordered", start?: number): ListItemAcc => ({
  kind, ilvl, start, paragraph: { type: "paragraph", content: [{ type: "text", text }] },
});
const shape = (nodes: JSONContent[]): string =>
  nodes.map((n) => {
    if (n.type === "paragraph") return n.content![0].text;
    if (n.type === "listItem") return shape(n.content!);
    return `${n.type === "orderedList" ? `ol${n.attrs!.start}` : "ul"}(${shape(n.content!)})`;
  }).join(" ");

describe("buildNestedList", () => {
  it("nests by level and comes back out, each list with its own first number", () => {
    expect(shape(buildNestedList([item("a", 0, "ordered", 3), item("b", 1, "bullet"), item("c", 2), item("d", 0)]))).toBe("ol3(a ul(b ol1(c)) d)");
  });
  it("another kind at the same level is another list", () => {
    expect(shape(buildNestedList([item("a", 0), item("b", 0, "bullet"), item("c", 1), item("d", 1, "bullet")]))).toBe("ol1(a) ul(b ol1(c) ul(d))");
  });
  it("a first line deep in a list starts one; nothing gives nothing", () => {
    expect(shape(buildNestedList([item("a", 2), item("b", 0)]))).toBe("ol1(a) ol1(b)");
    expect(buildNestedList([])).toEqual([]);
  });
});
