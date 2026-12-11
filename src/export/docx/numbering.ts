import { AlignmentType, LevelFormat } from "docx";
import type { Block } from "../document";

// Every list the document uses, once per list id (the first seen wins), found at top level and inside table cells.
const collectLists = (blocks: Block[], found = new Map<number, NonNullable<Block["list"]>>()) => {
  for (const b of blocks) {
    if (b.list && !found.has(b.list.id)) found.set(b.list.id, b.list);
    b.table?.rows.forEach((row) => row.forEach((cell) => collectLists(cell.blocks, found)));
  }
  return found;
};

// The numbering definitions for Word: one per list, nine levels each.
export const numberingConfig = (blocks: Block[]) =>
  [...collectLists(blocks).values()].map((list) => ({
    reference: `personal-word-${list.kind}-${list.id}`,
    levels: Array.from({ length: 9 }, (_, level) => ({
      level,
      format: list.kind === "ordered" ? LevelFormat.DECIMAL : LevelFormat.BULLET,
      text: list.kind === "ordered" ? `%${level + 1}.` : ["•", "◦", "▪"][level % 3],
      alignment: AlignmentType.START,
      start: level === list.level && list.kind === "ordered" ? list.start : 1,
      style: {
        paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } },
      },
    })),
  }));
