import { describe, expect, it } from "vitest";
import { hasReadableContent } from "./readContent";

const doc = (...content: unknown[]) => ({ type: "doc", content }) as Parameters<typeof hasReadableContent>[0];
const paragraph = (...content: unknown[]) => ({ type: "paragraph", ...(content.length ? { content } : {}) });
const text = (value: string) => ({ type: "text", text: value });

describe("hasReadableContent (RD-3)", () => {
  it("is false for an empty doc, one empty paragraph and two empty paragraphs", () => {
    expect(hasReadableContent(doc())).toBe(false);
    expect(hasReadableContent({ type: "doc" })).toBe(false);
    expect(hasReadableContent(doc(paragraph()))).toBe(false);
    expect(hasReadableContent(doc(paragraph(), paragraph()))).toBe(false);
  });

  it("is false for a paragraph holding only spaces", () => {
    expect(hasReadableContent(doc(paragraph(text("   "))))).toBe(false);
  });

  it("is true for text, an image alone, a table alone, a heading and a paragraph holding only a note marker", () => {
    expect(hasReadableContent(doc(paragraph(text("Words."))))).toBe(true);
    expect(hasReadableContent(doc({ type: "image", attrs: { assetId: "a1" } }))).toBe(true);
    expect(
      hasReadableContent(
        doc({ type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [paragraph()] }] }] }),
      ),
    ).toBe(true);
    expect(hasReadableContent(doc({ type: "heading", attrs: { level: 2 }, content: [text("Part")] }))).toBe(true);
    expect(hasReadableContent(doc(paragraph({ type: "footnoteReference", attrs: { id: "fn1" } })))).toBe(true);
  });
});
