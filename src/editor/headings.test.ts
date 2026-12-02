import { describe, expect, it } from "vitest";
import { getSchema, type JSONContent } from "@tiptap/core";
import { documentExtensions } from "./extensions";
import { headingsOf } from "./headings";

const schema = getSchema(documentExtensions());
const doc = (content: JSONContent[]) => schema.nodeFromJSON({ type: "doc", content });
const h = (level: number, text: string): JSONContent => ({ type: "heading", attrs: { level }, content: text ? [{ type: "text", text }] : [] });
const p = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });

describe("headingsOf", () => {
  it("lists level 1 and 2 headings in order with the position of each", () => {
    const d = doc([p("intro"), h(1, "One"), p("body"), h(2, "Two")]);
    const found = headingsOf(d);
    expect(found.map((x) => [x.level, x.text])).toEqual([[1, "One"], [2, "Two"]]);
    for (const x of found) expect(d.nodeAt(x.pos)?.type.name).toBe("heading");
  });
  it("skips empty headings and levels below 2", () => {
    const found = headingsOf(doc([h(1, ""), h(3, "Deep"), h(2, "Kept"), p("x")]));
    expect(found.map((x) => [x.level, x.text])).toEqual([[2, "Kept"]]);
  });
  it("finds headings inside other blocks too", () => {
    const d = doc([{ type: "blockquote", content: [h(1, "Quoted")] }]);
    expect(headingsOf(d).map((x) => x.text)).toEqual(["Quoted"]);
  });
});
