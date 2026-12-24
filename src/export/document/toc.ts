import type { Block } from "./index";

export type TocEntry = { level: 1 | 2; text: string };

/** The top-level headings of level 1 and 2 (no level is 1), without the project-name line, deeper ones and headings in tables. */
export function tocEntries(blocks: Block[]): TocEntry[] {
  const found: TocEntry[] = [];
  for (const block of blocks) {
    if (block.kind !== "heading" || block.listed === false) continue;
    const level = Number(block.level === undefined ? 1 : block.level);
    // Several spaces are one, as the page shows them (a citation left out stood between two).
    const text = (block.words ?? block.runs.map((r) => r.text).join("")).replace(/ +/g, " ").trim();
    if (text && (level === 1 || level === 2)) found.push({ level, text });
  }
  return found;
}

/**
 * What every file's contents lists: the typed headings, then the list's title and the notes a file prints after them.
 * Nothing when no heading was typed, as the Export box says. The export's own "Notes" heading has no `words`.
 */
export function contentsEntries(blocks: Block[], extra: { list?: string; notes?: boolean } = {}): TocEntry[] {
  const found = tocEntries(blocks);
  const typed = tocEntries(blocks.filter((b) => b.words !== undefined)).length;
  if (!typed) return [];
  const gathered = found.length > typed;
  if (extra.list) found.push({ level: 1, text: extra.list });
  if (extra.notes && !gathered) found.push({ level: 1, text: "Notes" });
  return found;
}
