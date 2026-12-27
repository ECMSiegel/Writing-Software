/** Pure text statistics behind the Prose check "Views" tab. Nothing here is stored in a project. */

export type WordCount = { word: string; count: number };
export type PhraseCount = { phrase: string; count: number };
export type SentenceSpan = { from: number; to: number; words: number };

const STOP_WORDS = new Set(
  ("a about above after again against all also am an and any are aren't as at be because been before being below between both but by " +
    "can can't cannot could couldn't did didn't do does doesn't doing don't down during each few for from further had hadn't has hasn't " +
    "have haven't having he he'd he'll he's her here hers herself him himself his how i i'd i'll i'm i've if in into is isn't it it's its " +
    "itself just let's me more most mustn't my myself no nor not of off on once only or other ought our ours ourselves out over own same " +
    "shan't she she'd she'll she's should shouldn't so some such than that that's the their theirs them themselves then there there's " +
    "these they they'd they'll they're they've this those through to too under until up very was wasn't we we'd we'll we're we've were " +
    "weren't what what's when when's where where's which while who who's whom why why's will with won't would wouldn't you you'd you'll " +
    "you're you've your yours yourself yourselves").split(" "),
);

/** Numbers with an inner point or comma stay one word; words keep inner apostrophes and hyphens. */
const WORD = /\p{N}+(?:[.,]\p{N}+)+|[\p{L}\p{N}\p{M}]+(?:['’-][\p{L}\p{N}\p{M}]+)*/gu;
const PURE_NUMBER = /^\p{N}+(?:[.,]\p{N}+)*$/u;
const ABBREVIATIONS = new Set(["mr", "mrs", "ms", "dr", "prof", "st", "vs", "etc", "e.g", "i.e", "fig"]);

/** Lower-case words of a text; curly apostrophes become straight ones. */
function tokens(text: string): string[] {
  return (text.match(WORD) ?? []).map((word) => word.replace(/’/g, "'").toLocaleLowerCase());
}

export function wordFrequency(text: string, ignore: string[]): WordCount[] {
  const skip = new Set(ignore.map((word) => word.trim().toLocaleLowerCase().replace(/’/g, "'")).filter(Boolean));
  const counts = new Map<string, number>();
  for (const word of tokens(text)) {
    if (STOP_WORDS.has(word) || skip.has(word) || PURE_NUMBER.test(word)) continue;
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return [...counts]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count || (a.word < b.word ? -1 : a.word > b.word ? 1 : 0))
    .slice(0, 30);
}

/** Sentences as offsets into the text. A sentence ends at . ! ? or an ellipsis (with any closing quote or bracket)
 *  before a space or the end, or at a line break; "3.5", "Mr." and a single initial do not end one. */
export function sentenceSpans(text: string): SentenceSpan[] {
  const spans: SentenceSpan[] = [];
  let start = 0;
  const push = (end: number) => {
    const words = tokens(text.slice(start, end)).length;
    if (words > 0) {
      let from = start;
      while (from < end && /\s/.test(text[from])) from++;
      let to = end;
      while (to > from && /\s/.test(text[to - 1])) to--;
      spans.push({ from, to, words });
    }
    start = end;
  };
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\n") {
      push(i);
      i++;
      start = i;
      continue;
    }
    if (/[.!?…]/.test(ch)) {
      let j = i + 1;
      while (j < text.length && /[.!?…]/.test(text[j])) j++;
      while (j < text.length && /["'”’)\]\uFFFC]/.test(text[j])) j++;
      let ends = j >= text.length || /\s/.test(text[j]);
      if (ends && ch === "." && j === i + 1) {
        // Only the last few characters matter ("e.g", "prof"); a longer look-back made this quadratic.
        // A whole word: the "st" of "1st" and the "t" of "can't" are none. "no" is one only before a number ("No. 5", "No. IX").
        const last = text.slice(Math.max(0, i - 12), i);
        const before = /(?<![\p{L}\p{N}\p{M}.]|\p{L}['’])([\p{L}.]+)$/u.exec(last)?.[1]?.toLocaleLowerCase() ?? "";
        const abbreviation = before === "no" ? /^\s*(\d|(?!I\b)[IVXLCDM]+(?![\p{L}\p{M}\p{N}'’]))/u.test(text.slice(j, j + 12)) : ABBREVIATIONS.has(before);
        if (abbreviation || /^\p{L}$/u.test(before) || /(?<!\p{L})\p{Lu}['’]\p{Lu}$/u.test(last)) ends = false; // "J.", "O'B."
      }
      if (ends) push(j);
      i = j;
      continue;
    }
    i++;
  }
  push(text.length);
  return spans;
}

/** Two to four word phrases used three or more times inside a sentence. Phrases of only stop words are left out,
 *  and a phrase inside a longer one with the same count is dropped. */
export function repeatedPhrases(text: string, ignore: string[] = []): PhraseCount[] {
  const skip = new Set(ignore.map((word) => word.trim().toLocaleLowerCase().replace(/’/g, "'")).filter(Boolean));
  const counts = new Map<string, number>();
  for (const span of sentenceSpans(text)) {
    const words = tokens(text.slice(span.from, span.to));
    for (let n = 2; n <= 4; n++) {
      for (let i = 0; i + n <= words.length; i++) {
        const gram = words.slice(i, i + n);
        if (gram.every((word) => STOP_WORDS.has(word)) || gram.some((word) => skip.has(word))) continue;
        const key = gram.join(" ");
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
  }
  const repeated = new Map([...counts].filter(([, count]) => count >= 3));
  // A phrase is dropped when a longer repeated phrase with the same count contains it: look at each repeated
  // phrase's own shorter parts instead of comparing every pair.
  const covered = new Set<string>();
  for (const [phrase, count] of repeated) {
    const words = phrase.split(" ");
    for (let n = 2; n < words.length; n++) {
      for (let i = 0; i + n <= words.length; i++) {
        const part = words.slice(i, i + n).join(" ");
        if (repeated.get(part) === count) covered.add(part);
      }
    }
  }
  const kept = [...repeated].filter(([phrase]) => !covered.has(phrase));
  return kept
    .map(([phrase, count]) => ({ phrase, count }))
    .sort((a, b) => b.count - a.count || b.phrase.split(" ").length - a.phrase.split(" ").length || (a.phrase < b.phrase ? -1 : 1))
    .slice(0, 20);
}
