import type { JSONContent } from "@tiptap/react";
import type { Block, Inline, ListInfo } from "./index";
import { points } from "./inline";
import { tableBlock } from "./tables";

// Walks the document and appends blocks; one numbering id per source list.
export function createVisit(
  blocks: Block[],
  textWidth: number,
  inline: (node: JSONContent) => Inline[],
  imageBlock: (node: JSONContent, maxWidth: number) => Block[],
  look?: "indent" | "space",
  size = 12,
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
      out.push(...imageBlock(node, maxWidth));
      return;
    }
    if (node.type === "table") {
      tableBlock(node, maxWidth, out, visit);
      return;
    }
    if (["paragraph", "heading", "codeBlock"].includes(node.type ?? "")) {
      // The look is a default for body paragraphs (top level, not in a list or a table cell):
      // a paragraph's own indent or spacing always wins.
      const body = node.type === "paragraph" && out === blocks && !list && !!look;
      out.push({
        kind: node.type!,
        level: node.attrs?.level,
        align: node.attrs?.textAlign,
        lineHeight: parseFloat(node.attrs?.lineHeight) || undefined,
        spaceBefore: points(node.attrs?.spaceBefore),
        indentLeft: points(node.attrs?.indentLeft),
        indentRight: points(node.attrs?.indentRight),
        firstLineIndent:
          points(node.attrs?.firstLineIndent) ??
          // A centred or right-aligned line is never indented: the indent would push it off-centre.
          (node.type === "paragraph" && ["center", "right"].includes(node.attrs?.textAlign) ? 0 : undefined) ??
          (body ? (look === "indent" ? 36 : 0) : undefined),
        spaceAfter:
          points(node.attrs?.spaceAfter) ??
          (body && look === "space" ? size : undefined),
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
    if (node.type === "blockquote") {
      // Turabian block quotation: 0.5 in from the left as a block, single-spaced, no first-line indent,
      // a blank line before and after, no quotation marks. Gathered apart so the paragraph look skips it.
      const inner: Block[] = [];
      (node.content ?? []).forEach((n) => visit(n, prefix, list, inner, maxWidth));
      let seen = 0;
      inner.forEach((b) => {
        if (b.kind !== "paragraph") return;
        b.indentLeft = (b.indentLeft ?? 0) + 36;
        b.lineHeight ??= 1;
        if (b.list) return;
        // Turabian 25.2.2.1: the first paragraph is flush, later ones take a first-line indent.
        b.firstLineIndent ??= seen++ ? 36 : 0;
      });
      if (inner.length) {
        inner[0].spaceBefore ??= size;
        inner[inner.length - 1].spaceAfter ??= size;
      }
      out.push(...inner);
      return;
    }
    (node.content ?? []).forEach((n) => visit(n, prefix, list, out, maxWidth));
  };
  return visit;
}
