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
  it("reads a line break as one space, and a heading of only breaks as blank", () => {
    const br = { type: "hardBreak" };
    const words = (value: string) => ({ type: "text", text: value });
    const d = doc([
      { type: "heading", attrs: { level: 1 }, content: [words("Chapter One"), br, words("The Beginning")] },
      { type: "heading", attrs: { level: 1 }, content: [br, br] },
    ]);
    expect(headingsOf(d).map((x) => x.text)).toEqual(["Chapter One The Beginning"]);
  });
  it("leaves out a damaged level between 1 and 2", () => {
    expect(headingsOf(doc([h(1.5, "Damaged"), h(2, "Kept")])).map((x) => x.text)).toEqual(["Kept"]);
  });
  it("skips headings inside table cells and headers", () => {
    const d = doc([
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              { type: "tableHeader", content: [h(1, "Header cell heading")] },
              { type: "tableCell", content: [h(2, "Body cell heading")] },
            ],
          },
        ],
      },
      h(1, "Outside table"),
    ]);
    expect(headingsOf(d).map((x) => x.text)).toEqual(["Outside table"]);
  });
});
