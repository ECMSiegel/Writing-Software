import type { JSONContent } from "@tiptap/react";
import type { Inline } from "./index";

export function points(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const n = parseFloat(String(value));
  if (!Number.isFinite(n)) return undefined;
  return String(value).endsWith("in")
    ? n * 72
    : String(value).endsWith("px")
      ? n * 0.75
      : n;
}

// Turns a rich-text node into styled runs; footnote references go to the notes list.
export function createInline(reference: (node: JSONContent) => Inline[]) {
  const inline = (node: JSONContent): Inline[] => {
    if (node.type === "footnoteReference") return reference(node);
    if (node.type === "hardBreak") return [{ text: "", lineBreak: true }];
    if (node.type === "text")
      return [
        {
          text: node.text ?? "",
          bold: node.marks?.some((m) => m.type === "bold"),
          italic: node.marks?.some((m) => m.type === "italic"),
          underline: node.marks?.some((m) => m.type === "underline"),
          strike: node.marks?.some((m) => m.type === "strike"),
          link: node.marks?.find((m) => m.type === "link")?.attrs?.href,
          fontFamily:
            node.marks?.find((m) => m.type === "textFormat")?.attrs
              ?.fontFamily ?? undefined,
          fontSize:
            parseFloat(
              node.marks?.find((m) => m.type === "textFormat")?.attrs?.fontSize,
            ) || undefined,
        },
      ];
    return (node.content ?? []).flatMap(inline);
  };
  return inline;
}
