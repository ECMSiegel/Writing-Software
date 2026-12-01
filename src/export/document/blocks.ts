import type { JSONContent } from "@tiptap/react";
import type { Block, Inline, ListInfo } from "./index";
import { points } from "./inline";
import { tableBlock } from "./tables";

// Walks the document and appends blocks; one numbering id per source list.
export function createVisit(
  blocks: Block[],
  textWidth: number,
  inline: (node: JSONContent) => Inline[],
  imageBlock: (node: JSONContent, maxWidth: number) => Block,
) {
  let nextListId = 0;
  const visit = (
    node: JSONContent,
    prefix = "",
    list?: ListInfo,
    out: Block[] = blocks,
    maxWidth: number = textWidth,
  ) => {
    if (node.type === "image") {
      out.push(imageBlock(node, maxWidth));
      return;
    }
    if (node.type === "table") {
      tableBlock(node, maxWidth, out, visit);
      return;
    }
    if (["paragraph", "heading", "codeBlock"].includes(node.type ?? "")) {
      out.push({
        kind: node.type!,
        level: node.attrs?.level,
        align: node.attrs?.textAlign,
        lineHeight: parseFloat(node.attrs?.lineHeight) || undefined,
        spaceBefore: points(node.attrs?.spaceBefore),
        indentLeft: points(node.attrs?.indentLeft),
        indentRight: points(node.attrs?.indentRight),
        firstLineIndent: points(node.attrs?.firstLineIndent),
        spaceAfter: points(node.attrs?.spaceAfter),
        style: node.attrs?.paragraphStyle ?? node.attrs?.screenplayStyle,
        list,
        runs: [...(prefix ? [{ text: prefix }] : []), ...inline(node)],
      });
      return;
    }
    if (node.type === "pageBreak") {
      out.push({ kind: "pageBreak", runs: [] });
      return;
    }
    if (node.type === "horizontalRule") {
      out.push({ kind: "paragraph", runs: [{ text: "--" }] });
      return;
    }
    if (node.type === "bulletList" || node.type === "orderedList") {
      // One numbering instance per source list, so Word continues 7, 8, 9
      // instead of restarting the start value on every item's paragraph.
      const id = nextListId++;
      const level = (list?.level ?? -1) + 1;
      const start = Number(node.attrs?.start ?? 1);
      (node.content ?? []).forEach((child, i) =>
        (child.content ?? []).forEach((p) =>
          visit(
            p,
            "",
            {
              kind: node.type === "bulletList" ? "bullet" : "ordered",
              level,
              id,
              start,
              number: node.type === "orderedList" ? start + i : undefined,
            },
            out,
            maxWidth,
          ),
        ),
      );
      return;
    }
    (node.content ?? []).forEach((n) => visit(n, prefix, list, out, maxWidth));
  };
  return visit;
}
