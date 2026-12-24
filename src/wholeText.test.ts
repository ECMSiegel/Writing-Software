import { getSchema } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { createCommentAnchor, resolveCommentAnchor } from "./editor/commentAnchors";
import { documentExtensions } from "./editor/extensions";
import type { Annotation } from "./model";
import { makeHighlight } from "./research/pdf/highlights";
import type { PageText } from "./research/pdf/pageText";
import { wholeText } from "./wholeText";

const HALF = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

describe("a cut never leaves half an emoji in the project", () => {
  it("drops a half at either end and nothing else", () => {
    expect(wholeText("\ude00abc\ud83d")).toBe("abc");
    expect(wholeText("😀abc😀")).toBe("😀abc😀");
    expect(wholeText("")).toBe("");
  });

  it("in a comment's words before and after, and the comment still finds its place", () => {
    const before = "😀" + "a".repeat(47);
    const after = "b".repeat(47) + "😀";
    const doc = getSchema(documentExtensions()).nodeFromJSON({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: before + "word" + after }] }],
    });
    const from = 1 + before.length;
    const anchor = createCommentAnchor(doc, from, from + 4, 0)!;
    expect(anchor.prefix).toBe("a".repeat(47));
    expect(anchor.suffix).toBe("b".repeat(47));
    expect(resolveCommentAnchor({ anchor, quote: "word" } as Annotation, doc)).toMatchObject({ from, to: from + 4 });
  });

  it("in a PDF highlight's words before and after", () => {
    const text = "😀" + "a".repeat(29) + "word" + "b".repeat(29) + "😀";
    const mark = makeHighlight({ index: 0, joined: { text } } as PageText, "h", "a", 31, 35, []);
    expect([mark.before, mark.text, mark.after].join("|")).toBe(`${"a".repeat(29)}|word|${"b".repeat(29)}`);
    expect(JSON.stringify(mark)).not.toMatch(HALF);
  });
});
