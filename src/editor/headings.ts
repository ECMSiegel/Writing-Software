import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

export type HeadingEntry = { level: 1 | 2; text: string; pos: number };

/** The headings of a document, in order: levels 1 and 2 (deeper ones, which the editor does not offer, and empty ones are left out). */
export function headingsOf(doc: ProseMirrorNode): HeadingEntry[] {
  const found: HeadingEntry[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "tableCell" || node.type.name === "tableHeader") return false;
    if (node.type.name !== "heading") return;
    const text = node.textBetween(0, node.content.size, "", (leaf) => (leaf.type.name === "hardBreak" ? " " : "")).trim();
    const level = Number(node.attrs.level);
    if (text && (level === 1 || level === 2)) found.push({ level, text, pos });
    return false;
  });
  return found;
}
