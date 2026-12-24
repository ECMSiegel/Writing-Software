import type { JSONContent } from "@tiptap/core";
import type { Project } from "../model";

export type ContentsItem = { entryId: string; ordinal: number; level: 1 | 2; text: string };

let cachedEntries: Project["entries"] | undefined;
let cachedOrder: Project["order"] | undefined;
let cachedItems: ContentsItem[] | undefined;

/** A heading's words as every contents list shows them: a break is a space, a note or a citation is nothing. */
export function textDescendants(node: JSONContent): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return " ";
  return (node.content ?? []).map(textDescendants).join("");
}

function collectHeadings(node: JSONContent, entryId: string, items: ContentsItem[], nextOrdinal: { value: number }): void {
  if (node.type === "tableCell" || node.type === "tableHeader") return;
  if (node.type === "heading") {
    // The editor reads a heading stored without a level as level 1.
    const level = Number(node.attrs?.level === undefined ? 1 : node.attrs.level);
    const text = textDescendants(node).trim();
    if ((level === 1 || level === 2) && text) {
      items.push({ entryId, ordinal: nextOrdinal.value++, level, text });
    }
    return;
  }
  for (const child of node.content ?? []) collectHeadings(child, entryId, items, nextOrdinal);
}

/** Lists level 1 and 2 headings in section order, excluding table contents. */
export function contentsOf(project: Project): ContentsItem[] {
  if (project.entries === cachedEntries && project.order === cachedOrder && cachedItems) return cachedItems;

  const entries = new Map(project.entries.map((entry) => [entry.id, entry]));
  const items: ContentsItem[] = [];
  for (const entryId of project.order) {
    const entry = entries.get(entryId);
    if (!entry || entry.kind !== "section") continue;
    collectHeadings(entry.content, entry.id, items, { value: 0 });
  }

  cachedEntries = project.entries;
  cachedOrder = project.order;
  cachedItems = items;
  return items;
}
