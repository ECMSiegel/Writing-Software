import type { JSONContent } from "@tiptap/react";
import type { Inline } from "./index";
import { printColour, printHighlight } from "../../editor/colours";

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

// Colour and highlight as print hex; the keys are absent (not undefined) when unset.
function tint(attrs?: Record<string, unknown>) {
  const color = printColour(attrs?.color);
  const highlight = printHighlight(attrs?.highlight);
  return { ...(color ? { color } : {}), ...(highlight ? { highlight } : {}) };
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
          ...(node.marks?.some((m) => m.type === "superscript") ? { superscript: true } : {}),
          ...(node.marks?.some((m) => m.type === "subscript") ? { subscript: true } : {}),
          link: node.marks?.find((m) => m.type === "link")?.attrs?.href,
          fontFamily:
            node.marks?.find((m) => m.type === "textFormat")?.attrs
              ?.fontFamily ?? undefined,
          fontSize:
            parseFloat(
              node.marks?.find((m) => m.type === "textFormat")?.attrs?.fontSize,
            ) || undefined,
          ...tint(node.marks?.find((m) => m.type === "textFormat")?.attrs),
        },
      ];
    return (node.content ?? []).flatMap(inline);
  };
  return inline;
}
