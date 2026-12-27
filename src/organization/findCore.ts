// The one definition of "a match" for the Find bar (src/editor/find.ts) and for Find and
// Replace across a project (replaceAll.ts), so the two always agree.

export type FindOptions = { caseSensitive: boolean; wholeWord: boolean };

/** Stands in for a non-text inline node (footnote reference, hard break, image) so no match runs across it. */
export const LEAF = "￼";
export const WORD = /[\p{L}\p{N}_]/u;

/** What makes two characters side by side one word: vowel signs, accents and joiners too, but not the mark that colours an emoji. */
const JOINED = /(?![\uFE0E\uFE0F])[\p{L}\p{N}\p{M}\p{Join_Control}_]/u;
/** Whether a word goes on across the place `at` of `text`. */
const insideWord = (text: string, at: number) =>
  at > 0 && at < text.length &&
  JOINED.test(text.slice(Math.max(0, at - 2), at).match(/.$/su)![0]) && JOINED.test(String.fromCodePoint(text.codePointAt(at)!));

/** Start and end offsets of each match of `query` in `text`. Matches never overlap and are never empty. */
export function findTextRanges(text: string, query: string, opts: FindOptions): [number, number][] {
  if (!query || query.includes(LEAF)) return [];
  const re = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), opts.caseSensitive ? "gu" : "giu");
  const found: [number, number][] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const at = m.index;
    const end = at + m[0].length;
    if (!opts.wholeWord || (!insideWord(text, at) && !insideWord(text, end))) found.push([at, end]);
  }
  return found;
}
