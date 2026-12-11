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
  pdfText?: string;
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

const pageWordCache = new WeakMap<PageText, Partial<Record<Variant, Word[]>>>();
function pageWords(page: PageText, variant: Variant): Word[] {
  let cached = pageWordCache.get(page);
  if (!cached) pageWordCache.set(page, (cached = {}));
  return (cached[variant] ??= wordsOf(page.text(variant).text));
}

const wholeCache = new WeakMap<DocumentText, Partial<Record<Variant, StreamWord[]>>>();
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

/** Where `keys` first occur in a row in the stream, at or after `from`; -1 when they do not. */
function findRun(words: StreamWord[], keys: string[], from = 0): number {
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

type Prepared = { normalised: string; all: Word[]; segments: Word[][]; modified: boolean; notes: string[] };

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
  text = text.replace(/\[[^\]]*\]/g, () => {
    if (!notes.includes(NOTE_BRACKET)) notes.push(NOTE_BRACKET);
    return "…";
  });
  text = text.replace(/\. \. \./g, "…").replace(/\.{3}/g, "…");
  const parts = text.split("…");
  if (parts.length > 1) notes.unshift(NOTE_OMISSION);
  const segments = parts.map((part) => wordsOf(normaliseText(part).text)).filter((words) => words.length > 0);
  return { normalised, all: wordsOf(normalised), segments, modified: notes.length > 0, notes };
}

/** The page a locator means, or null when it names none. */
function citedPage(labels: string[] | null, pageCount: number, locator: string | undefined): number | null {
  const typed = locator?.trim() ?? "";
  if (typed === "") return null;
  const found = indexForLabel(labels, typed) ?? indexForLabel(labels, typed.match(/\d+|[ivxlcdm]+/i)?.[0] ?? "");
  return found !== null && found < pageCount ? found : null;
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
  const cited = citedPage(labels, doc.pageCount, quotation.locator);
  const whole: Scope = { from: 0, to: doc.pageCount - 1, whole: true };
  const scopes: Scope[] = cited === null ? [whole] : [{ from: Math.max(0, cited - 1), to: Math.min(doc.pageCount - 1, cited + 1), whole: false }, whole];

  const withPage = (result: QuoteResult): QuoteResult => {
    if (!result.found) return result;
    const typed = quotation.locator?.trim() ?? "";
    if (typed === "") return { ...result, pageNote: "not-cited" };
    if (cited !== null && result.found.page === cited) return { ...result, pageNote: "same" };
    return { ...result, pageNote: "differs", citedLabel: cited === null ? typed : labelFor(labels, cited) };
  };

  const keys = prepared.all.map((w) => w.key);
  for (const scope of scopes) {
    for (const variant of VARIANTS) {
      const words = stream(doc, variant, scope);
      const at = findRun(words, keys);
      if (at >= 0) return withPage({ kind: "exact", notes: [], found: foundAt(doc, labels, words, at, at + keys.length - 1, variant) });
    }
  }

  if (prepared.modified && prepared.segments.length > 0) {
    for (const scope of scopes) {
      for (const variant of VARIANTS) {
        const words = stream(doc, variant, scope);
        let from = 0;
        let first = -1;
        let last = -1;
        for (const segment of prepared.segments) {
          const at = findRun(words, segment.map((w) => w.key), from);
          if (at < 0) {
            first = -1;
            break;
          }
          if (first < 0) first = at;
          last = at + segment.length - 1;
          from = last + 1;
        }
        if (first >= 0) return withPage({ kind: "marked", notes: prepared.notes, found: foundAt(doc, labels, words, first, last, variant) });
      }
    }
  }

  const close = closest(doc, labels, scopes, prepared);
  if (close) return withPage(close);
  return { kind: "not-found", notes: [NOTE_OUT_OF_ORDER] };
}

/** The approximate pass: the nearest stretch of the PDF, if it is close enough. Whole-PDF search only for 150 words or fewer. */
function closest(doc: DocumentText, labels: string[] | null, scopes: Scope[], prepared: Prepared): QuoteResult | null {
  const mine = prepared.all;
  const keys = mine.map((w) => w.key);
  for (const scope of scopes) {
    if (scope.whole && keys.length > LONG_QUOTATION) continue;
    let best: { variant: Variant; words: StreamWord[]; cost: number; start: number; end: number } | null = null;
    for (const variant of VARIANTS) {
      const words = stream(doc, variant, scope);
      const fit = bestAlignment(keys, words.map((w) => w.key));
      if (!best || fit.cost < best.cost) best = { variant, words, ...fit };
    }
    if (!best || best.end <= best.start) continue;
    const passage = best.words.slice(best.start, best.end);
    const runs = diffAlignment(keys, passage.map((w) => w.key));
    const cost = runs.reduce((sum, r) => sum + (r.op === "same" ? 0 : r.count), 0);
    if (cost * 5 > keys.length) continue; // score below 0.80
    const shown = (words: Word[], from: number, count: number, source: (w: Word) => string) => words.slice(from, from + count).map(source).join(" ");
    const pdfShow = (w: Word & { page?: number }) => doc.pages[(w as StreamWord).page].text(best!.variant).text.slice(w.start, w.end);
    const mineShow = (w: Word) => prepared.normalised.slice(w.start, w.end);
    return {
      kind: "close",
      notes: prepared.notes,
      score: 1 - cost / keys.length,
      found: foundAt(doc, labels, best.words, best.start, best.end - 1, best.variant),
      pdfText: shown(passage, 0, passage.length, pdfShow),
      diff: runs.map((r) => ({
        op: r.op,
        ...(r.op !== "added" ? { mine: shown(mine, r.mine, r.count, mineShow) } : {}),
        ...(r.op !== "removed" ? { pdf: shown(passage, r.pdf, r.count, pdfShow) } : {}),
      })),
    };
  }
  return null;
}
