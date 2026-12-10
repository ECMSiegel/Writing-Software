// The one definition of "a match" for the Find bar (src/editor/find.ts) and for Find and
// Replace across a project (replaceAll.ts), so the two always agree.

export type FindOptions = { caseSensitive: boolean; wholeWord: boolean };

/** Stands in for a non-text inline node (footnote reference, hard break, image) so no match runs across it. */
export const LEAF = "￼";
const WORD = /[\p{L}\p{N}_]/u;

/** Start and end offsets of each match of `query` in `text`. Matches never overlap and are never empty. */
export function findTextRanges(text: string, query: string, opts: FindOptions): [number, number][] {
  if (!query || query.includes(LEAF)) return [];
  const re = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), opts.caseSensitive ? "gu" : "giu");
  const found: [number, number][] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const at = m.index;
    const end = at + m[0].length;
    if (end === at) { re.lastIndex++; continue; }
    const okStart = !opts.wholeWord || at === 0 || !WORD.test(text[at - 1]) || !WORD.test(text[at]);
    const okEnd = !opts.wholeWord || end === text.length || !WORD.test(text[end]) || !WORD.test(text[end - 1]);
    if (okStart && okEnd) found.push([at, end]);
  }
  return found;
}
