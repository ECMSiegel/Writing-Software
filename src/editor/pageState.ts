// The page view plugin's saved shape and key, kept apart so the key handlers
// (pageKeys.ts) can read them without importing the planner.
import { PluginKey } from "@tiptap/pm/state";
import type { DecorationSet } from "@tiptap/pm/view";

/**
 * A page boundary at `pos`: before a block, or (`inline`) before the first
 * character of a paragraph's line when the paragraph runs on to the next
 * page. `height` is the spacer's height in unzoomed layout px; `split` is
 * where, from the spacer's top, the page above ends (a click above it belongs
 * to that page, below it to the next).
 */
export type Boundary = {
  pos: number;
  height: number;
  split: number;
  inline?: boolean;
  /** The spacer sits inside a list, quote or table (not between top-level blocks). */
  nested?: boolean;
  /** Draw the spacer as a table row of this many columns. Not used yet. */
  row?: { columns: number };
  /** Draw a copy of the header row at `pos` after the spacer. Not used yet. */
  repeat?: { pos: number; height: number };
  /** One entry per quote the unit sits in, measured. Not used yet. */
  bar?: { left: number; width: number; blockLeft?: number }[];
};
/**
 * What the planner says about footnotes (card RP-15). Absent when no unit
 * carries a note: `reserves[p]` is the space page p keeps for its own notes
 * (0 for a page without any), `pageNotes[p]` the ids of those notes in
 * document order, `overlong` is set when a page's notes are taller than the
 * most the editor lets them take.
 */
export type NotePlan = { reserves?: number[]; pageNotes?: string[][]; overlong?: boolean };
export type PaginationState = NotePlan & {
  boundaries: Boundary[];
  pageCount: number;
  decorations: DecorationSet;
  /** Document range edited since the spacers were last placed. */
  dirty: { from: number; to: number } | null;
};
export const paginationKey = new PluginKey<PaginationState>("pagination");
