import { describe, expect, it } from "vitest";
import { getSchema, type JSONContent } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import { documentExtensions } from "./extensions";
import { buildQuoteInsertion } from "./commentAnchors";
import { positionAfterOuterQuote } from "./insertQuote";

const schema = getSchema(documentExtensions());
const p = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });
const longText = Array.from({ length: 101 }, (_, i) => `w${i}`).join(" ");
const longQuote = buildQuoteInsertion({ kind: "quote", text: longText }, "fn-1");
const shortQuote = buildQuoteInsertion({ kind: "quote", text: "short one" }, "fn-1");

function make(content: JSONContent[]): ProseMirrorNode {
  return schema.nodeFromJSON({ type: "doc", content });
}
// Position just inside the n-th text occurrence found by walking the doc.
function posOf(doc: ProseMirrorNode, needle: string, offset: number): number {
  let found = -1;
  doc.descendants((node, pos) => {
    if (found < 0 && node.isText && node.text?.includes(needle)) found = pos + node.text.indexOf(needle) + offset;
  });
  if (found < 0) throw new Error("needle not found");
  return found;
}
function insertAt(doc: ProseMirrorNode, caret: number, insertion: JSONContent[]) {
  const pos = positionAfterOuterQuote(doc, caret, insertion) ?? caret;
  const tr = EditorState.create({ schema, doc }).tr.insert(pos, insertion.map((n) => schema.nodeFromJSON(n)));
  return { pos, doc: tr.doc };
}
function maxQuoteDepth(doc: ProseMirrorNode): number {
  let max = 0;
  doc.descendants((node, pos) => {
    if (node.type.name !== "blockquote") return;
    let d = 0;
    const $p = doc.resolve(pos);
    for (let i = 1; i <= $p.depth; i += 1) if ($p.node(i).type.name === "blockquote") d += 1;
    max = Math.max(max, d + 1);
  });
  return max;
}

describe("positionAfterOuterQuote", () => {
  const quoteDoc = () => make([
    p("before"),
    { type: "blockquote", content: [p("alpha beta"), p("gamma delta")] },
    p("after"),
  ]);

  const cases: Array<[string, string, number]> = [
    ["start", "alpha", 0],
    ["middle", "beta", 2],
    ["end", "delta", 5],
  ];
  for (const [name, needle, offset] of cases) {
    it(`puts a long quote after the quotation with the caret at its ${name}`, () => {
      const doc = quoteDoc();
      const { doc: out } = insertAt(doc, posOf(doc, needle, offset), longQuote);
      expect(out.childCount).toBe(4);
      expect(out.child(1).type.name).toBe("blockquote");
      expect(out.child(1).textContent).toBe("alpha betagamma delta");
      expect(out.child(2).type.name).toBe("blockquote");
      expect(out.child(2).textContent).toContain("w100");
      expect(out.child(3).textContent).toBe("after");
      expect(maxQuoteDepth(out)).toBe(1);
      let refs = 0;
      out.child(2).descendants((n) => { if (n.type.name === "footnoteReference") refs += 1; });
      expect(refs).toBe(1);
    });
  }

  it("goes after the outermost quotation when the caret is in a list inside it", () => {
    const doc = make([
      { type: "blockquote", content: [
        p("intro"),
        { type: "bulletList", content: [{ type: "listItem", content: [p("item one")] }] },
      ] },
      p("after"),
    ]);
    const { doc: out } = insertAt(doc, posOf(doc, "item", 2), longQuote);
    expect(out.childCount).toBe(3);
    expect(out.child(0).textContent).toBe("introitem one");
    expect(out.child(1).type.name).toBe("blockquote");
    expect(maxQuoteDepth(out)).toBe(1);
  });

  it("returns null outside a quotation and for short quotes", () => {
    const doc = quoteDoc();
    expect(positionAfterOuterQuote(doc, posOf(doc, "before", 2), longQuote)).toBeNull();
    expect(positionAfterOuterQuote(doc, posOf(doc, "beta", 1), shortQuote)).toBeNull();
  });
});

describe("the defect without the positioning", () => {
  it("inserting at the caret nests the quote inside the quotation", () => {
    const doc = make([{ type: "blockquote", content: [p("alpha beta")] }]);
    const tr = EditorState.create({ schema, doc }).tr
      .insert(posOf(doc, "beta", 4), longQuote.map((n) => schema.nodeFromJSON(n)));
    // Naive insert at the caret is invalid here; ProseMirror refuses or nests.
    expect(maxQuoteDepth(tr.doc)).toBeGreaterThan(1);
  });
});
