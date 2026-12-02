import type { JSONContent } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

// A long (block) quotation inserted while the caret is inside a block
// quotation must land after the outermost quotation, never inside it
// (owner decision 25). Returns that position, or null when the caret is not
// inside a block quotation or the insertion is not a block quote.
export function positionAfterOuterQuote(
  doc: ProseMirrorNode,
  caret: number,
  insertion: JSONContent[],
): number | null {
  if (!insertion.some((node) => node.type === "blockquote")) return null;
  const $pos = doc.resolve(caret);
  for (let depth = 1; depth <= $pos.depth; depth += 1) {
    if ($pos.node(depth).type.name === "blockquote") return $pos.after(depth);
  }
  return null;
}
