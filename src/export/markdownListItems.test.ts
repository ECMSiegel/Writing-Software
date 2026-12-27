import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { parseManuscript } from "../import/manuscript";
import type { ExportProject } from "./document";
import { PNG_ID, cell, image, imageAssets, note, para, project, table, text } from "./media-fixtures";
import { projectMarkdown } from "./textExport";

const br: JSONContent = { type: "hardBreak" };
const item = (...content: JSONContent[]): JSONContent => ({ type: "listItem", content });
const numbers = (start: number, ...content: JSONContent[]): JSONContent => ({ type: "orderedList", attrs: { start }, content });
const bullets = (...content: JSONContent[]): JSONContent => ({ type: "bulletList", content });
const quote = (...content: JSONContent[]): JSONContent => ({ type: "blockquote", content });
const code = (value: string): JSONContent => ({ type: "codeBlock", content: [text(value)] });
type Shape = string | [string, ...Shape[]];
const shape = (n: JSONContent): Shape => {
  if (n.type === "paragraph" || n.type === "codeBlock") {
    const words = (n.content ?? []).map((c) => (c.type === "hardBreak" ? "|" : c.type === "footnoteReference" ? "*" : c.text)).join("");
    return n.type === "codeBlock" ? ["code", words.replace(/\n$/, "")] : words;
  }
  return [n.type === "orderedList" ? `numbers ${n.attrs?.start}` : n.type!, ...(n.content ?? []).map(shape)];
};
const read = (p: ExportProject) => shape(parseManuscript(projectMarkdown(p), "items.md").entries[0].content);

describe("what stands in a list item stays in it", () => {
  it("a quote, code with a blank line, and a list in the quote; the next number follows", () => {
    // "10. " is four wide: the room a reader would take for code outside a list.
    const p = project(
      numbers(9, item(para(text("nine")), quote(para(text("q1")), para(text("q2")), bullets(item(para(text("in")))))), item(para(text("ten")), code("let a\n\n  let b"), para(text("ten more"))), item(para(text("eleven")))),
      para(text("after")),
    );
    expect(read(p)).toEqual(["doc",
      ["numbers 9",
        ["listItem", "nine", ["blockquote", "q1", "q2", ["bulletList", ["listItem", "in"]]]],
        ["listItem", "ten", ["code", "let a\n\n  let b"], "ten more"],
        ["listItem", "eleven"]],
      "after"]);
  });

  it("the same one level deeper", () => {
    const p = project(bullets(item(para(text("a")), bullets(item(para(text("b")), code("x\ny"), quote(para(text("q")))), item(para(text("c"))))), item(para(text("d")))));
    expect(read(p)).toEqual(["doc", ["bulletList",
      ["listItem", "a", ["bulletList", ["listItem", "b", ["code", "x\ny"], ["blockquote", "q"]], ["listItem", "c"]]],
      ["listItem", "d"]]]);
  });

  it("a line break in an item, and the note in the paragraph after it", () => {
    const p = project(numbers(10, item(para(text("ten"), br, text("second line")), para(text("later"), note("n")))));
    expect(read(p)).toEqual(["doc", ["numbers 10", ["listItem", "ten|second line", "later*"]]]);
  });

  it("a picture and a table are written with the item's room", () => {
    const p = project(numbers(1,
      item(para(text("one")), image(PNG_ID, { caption: "A caption" }), table([cell("tableHeader", para(text("h")))], [cell("tableCell", para(text("c")))])),
      item(para(text("two")))));
    const lines = projectMarkdown(p, imageAssets()).trimEnd();
    expect(lines).toBe([
      "1. one", `   ![A red pixel](assets/${PNG_ID}.png)`, "   Figure: A caption", "   | h |\n   | --- |\n   | c |", "2. two",
    ].join("\n\n"));
  });

  it("an item that begins with an empty line or a blank keeps what follows in the list", () => {
    // Nothing may follow a marker alone and an empty line; the reader would take it out of the list.
    const p = project(
      bullets(
        item(para(), quote(para(text("said")))),
        item(para(), para(text("later")), code("x")),
        item(para(), bullets(item(para(text("in"))))),
        item(para(text(" one")), para(text("two"))),
        item(para(), para()),
      ),
      para(text("after")),
    );
    expect(projectMarkdown(p)).toBe("- > said\n\n- later\n\n  ```\n  x\n  ```\n\n- - in\n\n- one\n\n  two\n\n- \n\n  \n\nafter\n");
    expect(projectMarkdown(project(numbers(3, item(para(), image(PNG_ID)), item(para(text("four"))))), imageAssets())).toBe(
      `3. ![A red pixel](assets/${PNG_ID}.png)\n\n4. four\n`);
    // A list inside a list that holds no words is not written on one line: "- - -" would be a rule.
    expect(projectMarkdown(project(bullets(item(para(), bullets(item(para(), bullets(item(para()))))))))).toBe("- \n\n  - \n\n    -\n");
  });

  it("a plain list is written as before", () => {
    expect(projectMarkdown(project(numbers(10, item(para(text("a")), para(text("a2")), bullets(item(para(text("b"))), item(para())))), code("x\n\ny"), quote(para(text("q")))))).toBe(
      "10. a\n\n    a2\n\n    - b\n\n    - \n\n```\nx\n\ny\n```\n\n> q\n");
  });
});
