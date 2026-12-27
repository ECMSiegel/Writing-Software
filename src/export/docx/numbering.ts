import { AlignmentType, LevelFormat } from "docx";
import { allBlocks, type Block } from "../document";

// Every list the document uses, once per list id (the first seen wins), found at top level and inside table cells.
const collectLists = (blocks: Block[]) => {
  const found = new Map<number, NonNullable<Block["list"]>>();
  for (const b of allBlocks(blocks)) if (b.list && !found.has(b.list.id)) found.set(b.list.id, b.list);
  return found;
};

// Where a level's words begin, and how far the marker stands before them (twips).
const levelIndent = (level: number) => 720 * (level + 1);
const HANGING = 360;

/** A list paragraph's indent: the level's own (nothing written) or, with one set by hand, the two added. */
export const listIndent = (b: Block, list: NonNullable<Block["list"]>) => {
  const left = (b.indentLeft ?? 0) * 20, right = (b.indentRight ?? 0) * 20, first = (b.firstLineIndent ?? 0) * 20;
  if (list.continued) return { left: levelIndent(list.level) + left, right, firstLine: first };
  if (!left && !right && !first) return undefined;
  const line = first - HANGING;
  return {
    ...(left || first ? { left: levelIndent(list.level) + left, ...(line < 0 ? { hanging: -line } : { firstLine: line }) } : {}),
    ...(right ? { right } : {}),
  };
};

// Word's own names for the later paragraphs of an item: no number, and the Word import knows by them where they belong.
const continueNumber = (level: number) => (level ? level + 1 : "");
export const continueStyle = (level: number) => `ListContinue${continueNumber(level)}`;
export const continueStyles = (blocks: Block[]) => {
  const levels = new Set(allBlocks(blocks).flatMap((b) => (b.list?.continued ? [b.list.level] : [])));
  return [...levels].sort((a, b) => a - b).map((level) => ({
    id: continueStyle(level),
    name: `List Continue ${continueNumber(level)}`.trim(),
    basedOn: "Normal",
  }));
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
        paragraph: { indent: { left: levelIndent(level), hanging: HANGING } },
      },
    })),
  }));
