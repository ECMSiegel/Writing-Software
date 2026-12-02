import type { Block } from "./index";

export type TocEntry = { level: 1 | 2; text: string };

/** What a table of contents lists: the top-level heading blocks of level 1 and 2 (deeper ones and headings inside tables are left out). */
export function tocEntries(blocks: Block[]): TocEntry[] {
  const found: TocEntry[] = [];
  for (const block of blocks) {
    if (block.kind !== "heading") continue;
    const level = block.level ?? 1;
    const text = block.runs.map((r) => r.text).join("").trim();
    if (text && level <= 2) found.push({ level: level <= 1 ? 1 : 2, text });
  }
  return found;
}
