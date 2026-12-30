/**
 * Compare one quotation with the words of a PDF and say how close they are (PLAN part PV, D10).
 * Pure code: it reads a DocumentText and never changes anything. Words are compared with case,
 * punctuation, Hebrew points and Arabic marks ignored; both forms of every page (`joined`, `kept`) are tried.
 */
import { foldForMatch, normaliseText, tokenise } from "./normalise";
import { indexForLabel, labelFor, usableLabels } from "./pageLabels";
import type { DocumentText, PageText, Variant } from "./pageText";

export const NOTE_NOTHING = "Nothing to compare.";
export const NOTE_OUT_OF_ORDER = "The PDF's text may be out of order, for example on two-column pages.";
export const NOTE_OMISSION = "Words are left out where the quotation has an ellipsis.";
export const NOTE_SIC = "[sic] is ignored.";
export const NOTE_BRACKET_LETTER = "A bracketed letter at the start of a word is read as that letter.";
export const NOTE_BRACKET = "Bracketed words are not compared.";

export type QuoteResult = {
  kind: "exact" | "marked" | "close" | "not-found" | "no-text";
  pageNote?: "same" | "differs" | "not-cited";
  found?: { page: number; label: string; variant: Variant; start: number; end: number };
  citedLabel?: string;
  notes: string[];
  score?: number;
  diff?: { op: "same" | "added" | "removed" | "changed"; mine?: string; pdf?: string }[];
};

/** A word: its comparing form and where it sits in the normalised text it came from. */
type Word = { key: string; start: number; end: number };
/** A word in a run of pages: which page (position in `doc.pages`) it is on. */
type StreamWord = Word & { page: number };
type Scope = { from: number; to: number; whole: boolean };

const LONG_QUOTATION = 150;

function wordsOf(normalised: string): Word[] {
  const folded = foldForMatch(normalised);
  return tokenise(folded.text).map((t) => ({ key: t.word, start: folded.map[t.start], end: folded.map[t.end] }));
}

let pageWordCache = new WeakMap<PageText, Partial<Record<Variant, Word[]>>>();
function pageWords(page: PageText, variant: Variant): Word[] {
  let cached = pageWordCache.get(page);
  if (!cached) pageWordCache.set(page, (cached = {}));
  return (cached[variant] ??= wordsOf(page.text(variant).text));
}

let wholeCache = new WeakMap<DocumentText, Partial<Record<Variant, StreamWord[]>>>();
function stream(doc: DocumentText, variant: Variant, scope: Scope): StreamWord[] {
  const build = () => {
    const out: StreamWord[] = [];
    for (let p = scope.from; p <= scope.to; p++) for (const w of pageWords(doc.pages[p], variant)) out.push({ ...w, page: p });
    return out;
  };
  if (!scope.whole) return build();
  let cached = wholeCache.get(doc);
  if (!cached) wholeCache.set(doc, (cached = {}));
  return (cached[variant] ??= build());
}

/** Lets go of the words cut from every PDF so far (tens of megabytes for a long one): for the end of a whole check. */
export function forgetWords(): void {
  pageWordCache = new WeakMap();
  wholeCache = new WeakMap();
}

/** Kept with the list of words it is about, and gone with it. */
const placesCache = new WeakMap<StreamWord[], Map<string, number[]>>();
/** Every place where `keys` occur in a row in the stream, in order: looked for only where the rarest of them stands. */
function runsOf(words: StreamWord[], keys: string[]): number[] {
  let places = placesCache.get(words);
  if (!places) {
    placesCache.set(words, (places = new Map()));
    for (let i = 0; i < words.length; i++) {
      const list = places.get(words[i].key);
      if (list) list.push(i);
      else places.set(words[i].key, [i]);
    }
  }
  let rarest = 0;
  let found = places.get(keys[0]) ?? [];
  for (let k = 1; k < keys.length; k++) {
    const list = places.get(keys[k]) ?? [];
    if (list.length < found.length) {
      rarest = k;
      found = list;
    }
  }
  return found.map((at) => at - rarest).filter((at) => at >= 0 && keys.every((key, k) => words[at + k]?.key === key));
}

/** Where `keys` first occur in a row in the stream, at or after `from`; -1 when they do not. */
function findRun(words: StreamWord[], keys: string[], from = 0): number {
  if (placesCache.has(words)) return runsOf(words, keys).find((at) => at >= from) ?? -1;
  const first = keys[0];
  for (let i = from; i + keys.length <= words.length; i++) {
    if (words[i].key !== first) continue;
    let k = 1;
    while (k < keys.length && words[i + k].key === keys[k]) k++;
    if (k === keys.length) return i;
  }
  return -1;
}

type Run = { op: "same" | "changed" | "removed" | "added"; mine: number; pdf: number; count: number };

/**
 * The cheapest place in `stream` to lay `quote` over, word by word: inserting, deleting or changing a word costs 1.
 * `start` and `end` are a half-open range of stream words.
 */
export function bestAlignment(quote: string[], words: string[]): { cost: number; start: number; end: number } {
  const m = quote.length;
  const n = words.length;
  let prev = new Int32Array(n + 1);
  let prevStart = Int32Array.from({ length: n + 1 }, (_, j) => j);
  let cur = new Int32Array(n + 1);
  let curStart = new Int32Array(n + 1);
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    curStart[0] = 0;
    const q = quote[i - 1];
    for (let j = 1; j <= n; j++) {
      let best = prev[j - 1] + (q === words[j - 1] ? 0 : 1);
      let from = prevStart[j - 1];
      const skipQuoteWord = prev[j] + 1;
      if (skipQuoteWord < best) {
        best = skipQuoteWord;
        from = prevStart[j];
      }
      const skipPdfWord = cur[j - 1] + 1;
      if (skipPdfWord < best) {
        best = skipPdfWord;
        from = curStart[j - 1];
      }
      cur[j] = best;
      curStart[j] = from;
    }
    [prev, cur] = [cur, prev];
    [prevStart, curStart] = [curStart, prevStart];
  }
  let end = 0;
  for (let j = 1; j <= n; j++) if (prev[j] < prev[end]) end = j;
  return { cost: prev[end], start: prevStart[end], end };
}

/** The word-by-word differences between a quotation and the stretch of PDF words it was laid over (both ends fixed). */
export function diffAlignment(quote: string[], passage: string[]): Run[] {
  const m = quote.length;
  const n = passage.length;
  const cost: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) cost[i][0] = i;
  for (let j = 0; j <= n; j++) cost[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      cost[i][j] = Math.min(cost[i - 1][j - 1] + (quote[i - 1] === passage[j - 1] ? 0 : 1), cost[i - 1][j] + 1, cost[i][j - 1] + 1);
    }
  }
  const runs: Run[] = [];
  const push = (op: Run["op"], mine: number, pdf: number) => {
    const last = runs[0];
    if (op === "same" && last?.op === "same" && last.mine === mine + 1 && last.pdf === pdf + 1) {
      last.mine = mine;
      last.pdf = pdf;
      last.count++;
    } else runs.unshift({ op, mine, pdf, count: 1 });
  };
  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && cost[i][j] === cost[i - 1][j - 1] + (quote[i - 1] === passage[j - 1] ? 0 : 1)) {
      push(quote[i - 1] === passage[j - 1] ? "same" : "changed", i - 1, j - 1);
      i--;
      j--;
    } else if (i > 0 && cost[i][j] === cost[i - 1][j] + 1) {
      push("removed", i - 1, j);
      i--;
    } else {
      push("added", i, j - 1);
      j--;
    }
  }
  return runs;
}

/** A word of the quotation as it is compared, with the letters to show for it. */
type Typed = Word & { typed: string };
type Prepared = { all: Typed[]; segments: Typed[][]; modified: boolean; ellipsis: boolean; notes: string[] };

const typedWordsOf = (normalised: string): Typed[] => wordsOf(normalised).map((w) => ({ ...w, typed: normalised.slice(w.start, w.end) }));

/** Split a normalised quotation at ellipses and brackets (D10); `[sic]` and `[T]he` are read through. */
function prepare(normalised: string): Prepared {
  const notes: string[] = [];
  let text = normalised.replace(/\[\s*(?:\.\.\.|\. \. \.)\s*\]/g, "...");
  text = text.replace(/\[sic\]/gi, () => {
    if (!notes.includes(NOTE_SIC)) notes.push(NOTE_SIC);
    return "";
  });
  text = text.replace(/\[(\p{L})\](?=\p{L})/gu, (_, letter: string) => {
    if (!notes.includes(NOTE_BRACKET_LETTER)) notes.push(NOTE_BRACKET_LETTER);
    return letter;
  });
  const ellipsis = /…|\.{3}|\. \. \./.test(text);
  text = text.replace(/\[[^\]]*\]/g, () => {
    if (!notes.includes(NOTE_BRACKET)) notes.push(NOTE_BRACKET);
    return "…";
  });
  text = text.replace(/\. \. \./g, "…").replace(/\.{3}/g, "…");
  const parts = text.split("…");
  if (parts.length > 1) notes.unshift(NOTE_OMISSION);
  const segments = parts.map((part) => typedWordsOf(normaliseText(part).text)).filter((words) => words.length > 0);
  return { all: typedWordsOf(normalised), segments, modified: notes.length > 0, ellipsis, notes };
}

type Pages = { from: number; to: number };

/** The pages a locator means ("12", "2-3", "321–28", "2, 4-5"), each range in the order typed; null when it names none. */
function citedPages(labels: string[] | null, pageCount: number, locator: string | undefined): Pages[] | null {
  const typed = locator?.trim() ?? "";
  const place = (text: string) => {
    const found = indexForLabel(labels, text);
    return found !== null && found < pageCount ? found : null;
  };
  const range = (part: string, k: number): Pages | null => {
    const text = part.trim().replace(/^(?:pages?|pp?)(?:\.\s*| )/i, "");
    const one = place(text);
    if (one !== null) return { from: one, to: one };
    if (/[^\d\s-]/.test(text)) {
      // Printed labels that are no plain numbers, and may hold a dash themselves ("A-1-A-3").
      for (let at = text.indexOf("-"); at >= 0; at = text.indexOf("-", at + 1)) {
        const from = place(text.slice(0, at));
        const to = place(text.slice(at + 1));
        if (from !== null && to !== null && to > from) return { from, to };
      }
      // After the first part of a list, "n. 4" is a note and no page.
      if (k > 0) return null;
    }
    const [, first = "", last = ""] = text.match(/(\d+|[ivxlcdm]+)(?:\s*-\s*(\d+|[ivxlcdm]+))?/i) ?? [];
    // "321–28" leaves out the figure its second number shares with the first.
    const end = /^\d+$/.test(first + last) ? first.slice(0, Math.max(0, first.length - last.length)) + last : last;
    // A range that begins before the file does (an excerpt) starts at the first printed page inside it.
    const inside = labels && !labels.includes(first) ? labels.findIndex((label) => Number(label) >= Number(first) && Number(label) <= Number(end)) : -1;
    const from = inside >= 0 ? inside : place(first);
    if (from === null) return null;
    // One that runs past the end of the file takes in the rest of it.
    const to = place(end) ?? (Number(end) > Number(first) ? pageCount - 1 : from);
    return { from, to: Math.max(from, to) };
  };
  // A printed label may itself hold a dash or a comma, so the whole locator is tried as one page first.
  const one = place(typed);
  if (one !== null) return [{ from: one, to: one }];
  const pages = normaliseText(typed).text.replace(/-+/g, "-").split(/[,;&]|\band\b/i).map(range).filter((r) => r !== null);
  return pages.length > 0 ? pages : null;
}

function foundAt(doc: DocumentText, labels: string[] | null, words: StreamWord[], first: number, last: number, variant: Variant): NonNullable<QuoteResult["found"]> {
  const a = words[first];
  const b = words[last];
  const end = b.page === a.page ? b.end : doc.pages[a.page].text(variant).text.length;
  return { page: a.page, label: labelFor(labels, a.page), variant, start: a.start, end };
}

const VARIANTS: Variant[] = ["joined", "kept"];

export function matchQuotation(doc: DocumentText, quotation: { text: string; locator?: string }): QuoteResult {
  if (!doc.hasText) return { kind: "no-text", notes: [] };
  const prepared = prepare(normaliseText(quotation.text).text);
  if (prepared.all.length === 0) return { kind: "not-found", notes: [NOTE_NOTHING] };

  const labels = usableLabels(doc.labels, doc.pageCount);
  const cited = citedPages(labels, doc.pageCount, quotation.locator);
  const whole: Scope = { from: 0, to: doc.pageCount - 1, whole: true };
  const after = (page: number) => Math.min(doc.pageCount - 1, page + 1);
  const isCited = (page: number) => cited !== null && cited.some((range) => page >= range.from && page <= range.to);
  const scopes: Scope[] = [...(cited ?? []).map(({ from, to }) => ({ from: Math.max(0, from - 1), to: after(to), whole: false })), whole];
  // Words standing as quoted are looked for from the cited page first, so a copy on the page before does not fault a right page.
  const wordForWord: Scope[] = [...(cited ?? []).map(({ from, to }) => ({ from, to: after(to), whole: false })), ...scopes];

  const withPage = (result: QuoteResult): QuoteResult => {
    if (!result.found) return result;
    const typed = quotation.locator?.trim() ?? "";
    if (typed === "") return { ...result, pageNote: "not-cited" };
    if (isCited(result.found.page)) return { ...result, pageNote: "same" };
    return { ...result, pageNote: "differs", citedLabel: cited === null ? typed : labelFor(labels, cited[0].from) };
  };

  const keys = prepared.all.map((w) => w.key);
  // Of a list of pages ("2, 4") each is looked at before a place on an uncited page is taken.
  let elsewhere: QuoteResult | null = null;
  for (const scope of wordForWord) {
    for (const variant of VARIANTS) {
      const words = stream(doc, variant, scope);
      const at = findRun(words, keys);
      if (at < 0) continue;
      const result = withPage({ kind: "exact", notes: [], found: foundAt(doc, labels, words, at, at + keys.length - 1, variant) });
      if (result.pageNote !== "differs") return result;
      elsewhere ??= result;
    }
  }
  if (elsewhere) return elsewhere;

  if (prepared.modified && prepared.segments.length > 0) {
    for (const scope of wordForWord) {
      for (const variant of VARIANTS) {
        const words = stream(doc, variant, scope);
        const starts: number[] = [];
        let from = 0;
        for (const segment of prepared.segments) {
          const at = findRun(words, segment.map((w) => w.key), from);
          if (at < 0) break;
          starts.push(at);
          from = at + segment.length;
        }
        if (starts.length < prepared.segments.length) continue;
        // The first standing of each piece gave the earliest end. Each earlier piece is now taken where it stands
        // closest before the next, so a short common one is not picked up on the pages before the passage.
        const stands = (piece: Word[], at: number) => piece.every((w, k) => words[at + k].key === w.key);
        let first = starts[starts.length - 1];
        for (let s = starts.length - 2; s >= 0; s--) {
          let at = first - prepared.segments[s].length;
          while (at > starts[s] && !stands(prepared.segments[s], at)) at--;
          first = at;
        }
        // That may have left the cited page for the one after it, where a quotation over the page break ends: a standing
        // of the first piece on the cited page is kept. On the page it is on, the passage begins at the first standing.
        let page = words[first].page;
        for (let at = first - 1; at >= starts[0]; at--) {
          const here = words[at].page;
          if (here !== page && (scope.whole || isCited(page) || !isCited(here))) continue;
          if (!stands(prepared.segments[0], at)) continue;
          first = at;
          page = here;
        }
        const result = withPage({ kind: "marked", notes: prepared.notes, found: foundAt(doc, labels, words, first, from - 1, variant) });
        if (result.pageNote !== "differs") return result;
        elsewhere ??= result;
      }
    }
    if (elsewhere) return elsewhere;
  }

  const close = closest(doc, labels, scopes, prepared);
  if (close) return withPage(close);
  return { kind: "not-found", notes: [NOTE_OUT_OF_ORDER] };
}

/**
 * The stretches of the stream (half-open, in order, apart) that can hold a close passage. None can be missed: in a close
 * passage at most `changes` words are wrong, missing or extra, and each of those spoils at most one piece of the quotation,
 * so of `changes` + 1 pieces one stands there word for word. The words before and after that piece can take up at most
 * `changes` places more than they do in the quotation, which gives both ends. Laying the quotation over these stretches
 * alone gives the very answer the whole stream would: the cheapest path to it lies inside one of them, and leaving words
 * out never makes another path cheaper, so every choice between equals falls the same way too.
 */
function stretches(words: StreamWord[], quote: string[]): [from: number, to: number][] {
  const changes = Math.floor(quote.length / 5); // a score of 0.80 or more
  const size = Math.floor(quote.length / (changes + 1));
  const starts: number[] = [];
  for (let at = 0; at <= changes * size; at += size) {
    for (const run of runsOf(words, quote.slice(at, at + size))) starts.push(run - at);
    if (starts.length * 4 > words.length) return [[0, words.length]]; // they stand nearly everywhere, as in a table of noughts
  }
  const found: [from: number, to: number][] = [];
  for (const start of starts.sort((a, b) => a - b)) {
    const from = Math.max(0, start - changes);
    const to = Math.min(words.length, start + quote.length + changes);
    const last = found[found.length - 1];
    if (last && from <= last[1]) last[1] = to;
    else found.push([from, to]);
  }
  return found;
}

/**
 * The approximate pass: the nearest stretch of the PDF, if it is close enough. The quotation is tried without [sic] and
 * the words in brackets, as in the exact pass, and with them, for brackets the source itself prints; fewer differences win.
 */
function closest(doc: DocumentText, labels: string[] | null, scopes: Scope[], prepared: Prepared): QuoteResult | null {
  const bare = prepared.segments.flat();
  for (const scope of scopes) {
    const without = closestIn(doc, labels, scope, bare, prepared.notes);
    const withAll = prepared.modified ? closestIn(doc, labels, scope, prepared.all, prepared.notes.filter((n) => n === NOTE_OMISSION && prepared.ellipsis)) : null;
    const best = without && withAll ? (withAll.cost < without.cost ? withAll : without) : (without ?? withAll);
    if (best) return best.result;
  }
  return null;
}

/** The nearest stretch of one scope to these words, with its number of differences. Whole-PDF search only for 150 words or fewer. */
function closestIn(doc: DocumentText, labels: string[] | null, scope: Scope, mine: Typed[], notes: string[]): { cost: number; result: QuoteResult } | null {
  const keys = mine.map((w) => w.key);
  if (keys.length === 0 || (scope.whole && keys.length > LONG_QUOTATION)) return null;
  let best: { variant: Variant; words: StreamWord[]; cost: number; start: number; end: number } | null = null;
  for (const variant of VARIANTS) {
    const words = stream(doc, variant, scope);
    for (const [from, to] of stretches(words, keys)) {
      const fit = bestAlignment(keys, words.slice(from, to).map((w) => w.key));
      if (!best || fit.cost < best.cost) best = { variant, words, cost: fit.cost, start: from + fit.start, end: from + fit.end };
    }
  }
  if (!best || best.end <= best.start) return null;
  const { variant, words, start, end } = best;
  const passage = words.slice(start, end);
  const runs = diffAlignment(keys, passage.map((w) => w.key));
  const cost = runs.reduce((sum, r) => sum + (r.op === "same" ? 0 : r.count), 0);
  if (cost * 5 > keys.length) return null; // score below 0.80
  const shown = <W extends Word>(from: W[], first: number, count: number, source: (w: W) => string) => from.slice(first, first + count).map(source).join(" ");
  const pdfShow = (w: StreamWord) => doc.pages[w.page].text(variant).text.slice(w.start, w.end);
  const mineShow = (w: Typed) => w.typed;
  return {
    cost,
    result: {
      kind: "close",
      notes,
      score: 1 - cost / keys.length,
      found: foundAt(doc, labels, words, start, end - 1, variant),
      diff: runs.map((r) => ({
        op: r.op,
        ...(r.op !== "added" ? { mine: shown(mine, r.mine, r.count, mineShow) } : {}),
        ...(r.op !== "removed" ? { pdf: shown(passage, r.pdf, r.count, pdfShow) } : {}),
      })),
    },
  };
}
