import type { JSONContent } from "@tiptap/react";

/**
 * RD-3: whether a section has anything to show on the Read paper. Empty paragraphs (none, or only
 * spaces and line breaks) are nothing; any other block (an image, a table, a heading) or a paragraph
 * holding a note marker or other inline node is something.
 */
export function hasReadableContent(content: JSONContent | undefined): boolean {
  return (content?.content ?? []).some((node) => {
    if (node.type !== "paragraph") return true;
    return (node.content ?? []).some((inline) =>
      inline.type === "text" ? (inline.text ?? "").trim() !== "" : inline.type !== "hardBreak",
    );
  });
}
