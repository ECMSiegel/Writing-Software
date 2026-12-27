// The one rule for "does what was typed find this?", for the command palette, Settings search and
// the Shortcuts search, so a word is read the same way everywhere.

/** Accents, Hebrew and Arabic points, the Arabic stretch mark and unseen characters (direction marks,
 *  soft hyphen). Not every combining mark: in Hindi and its neighbours the vowels are marks. */
const DROPPED = /[\u0300-\u036f\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u0610-\u061a\u0640\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e4\u06e7\u06e8\u06ea-\u06ed\p{Cf}]/gu;
/** Straight and curly apostrophes, and the Hebrew geresh. */
const APOSTROPHE = /['\u2018\u2019\u02bc\u05f3]/;
const CHUNK = /[\p{L}\p{N}\p{M}'\u2018\u2019\u02bc\u05f3]+/gu;

/** Text without capitals or accents, so two spellings of one word compare equal. */
export function fold(text: string): string {
  return text.normalize("NFKD").toLowerCase().replace(DROPPED, "");
}

/** Each run of letters as its pieces between apostrophes: "l'ecole" is ["l", "ecole"]. */
function runs(text: string): string[][] {
  return (fold(text).match(CHUNK) ?? [])
    .map((run) => run.split(APOSTROPHE).filter(Boolean))
    .filter((pieces) => pieces.length);
}

/** The words a text can be found by: "Writer's" gives "writers", "writer" and "s". */
export function foldWords(text: string): string[] {
  return runs(text).flatMap((pieces) => (pieces.length > 1 ? [pieces.join(""), ...pieces] : pieces));
}

/** The last search, read once: a list asks about the same one for every row, and it may be a long paste. */
let last = { query: "", empty: true, typed: [] as string[] };
function read(query: string) {
  if (query !== last.query)
    last = {
      query,
      empty: /^[\s\p{Cf}]*$/u.test(query),
      typed: [...new Set(runs(query).map((pieces) => pieces.join("")))],
    };
  return last;
}

/**
 * 1: every typed word starts a word of the `strong` parts, in any order (also when nothing is typed).
 * 2: it does only with help from whole words of the `weak` parts (a description, say).
 * 0: not found, or only symbols were typed.
 */
export function matchTier(query: string, strong: string[], weak: string[] = []): 0 | 1 | 2 {
  const { empty, typed } = read(query);
  if (!typed.length) return empty ? 1 : 0;
  const names = strong.flatMap(foldWords);
  const inName = (word: string) => names.some((name) => name.startsWith(word));
  if (typed.every(inName)) return 1;
  const mentioned = new Set(weak.flatMap(foldWords));
  return typed.every((word) => inName(word) || mentioned.has(word)) ? 2 : 0;
}
