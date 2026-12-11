/**
 * The text of one PDF page as the PDF tools use it (PLAN part PV, D5): two readings of the page
 * (`joined` removes a line-end hyphen, `kept` leaves it), each with a back-pointer to the raw text,
 * and an estimate of where any stretch of that text sits on the page.
 * Pure code: it takes the items PDF.js reads and never imports PDF.js.
 */
import { normaliseText, type Mapped } from "./normalise";

/** [x, y, width, height] as fractions of the page, origin top left. */
export type Rect = [x: number, y: number, w: number, h: number];

/** The parts of a PDF.js text item this code uses. */
export type PdfTextItem = { str: string; hasEOL: boolean; transform: number[]; width: number; height: number };

export type Variant = "joined" | "kept";

export type PageText = {
  index: number;
  width: number;
  height: number;
  joined: Mapped;
  kept: Mapped;
  empty: boolean;
  text(variant: Variant): Mapped;
  /** Where a stretch of normalised text (offsets into `text(variant)`) sits on the page. One rect per line. */
  rectsFor(variant: Variant, start: number, end: number): Rect[];
  /** The same words as offsets into the other form: a range found in one variant, given as a range of the other. */
  convertRange(from: Variant, start: number, end: number, to: Variant): [number, number];
};

export type DocumentText = {
  assetId: string;
  pageCount: number;
  labels: string[] | null;
  pages: PageText[];
  hasText: boolean;
};

const REAL_HYPHEN = /[-‐‑]/;
const SOFT_HYPHEN = "­";
const LETTER = /\p{L}/u;
const LOWER = /\p{Ll}/u;

/** The page's raw text: every item's text, and a line end after an item that ends a line. */
function rawOf(items: PdfTextItem[]): { raw: string; itemOf: number[]; offsetOf: number[] } {
  const chars: string[] = [];
  const itemOf: number[] = [];
  const offsetOf: number[] = [];
  items.forEach((it, n) => {
    for (let k = 0; k < it.str.length; k++) {
      chars.push(it.str[k]);
      itemOf.push(n);
      offsetOf.push(k);
    }
    if (it.hasEOL) {
      chars.push("\n");
      itemOf.push(n);
      offsetOf.push(it.str.length);
    }
  });
  return { raw: chars.join(""), itemOf, offsetOf };
}

/** One reading of the page: line ends become spaces, except where a word was broken by a hyphen. */
function variantOf(raw: string, joinHyphens: boolean): Mapped {
  const chars: string[] = [];
  const source: number[] = [];
  for (let r = 0; r < raw.length; r++) {
    const c = raw[r];
    if (c !== "\n") {
      chars.push(c);
      source.push(r);
      continue;
    }
    const prev = raw[r - 1] ?? "";
    const next = raw[r + 1] ?? "";
    const wordBreak = LOWER.test(next) && LETTER.test(raw[r - 2] ?? "");
    if (wordBreak && prev === SOFT_HYPHEN) continue;
    if (wordBreak && REAL_HYPHEN.test(prev)) {
      if (joinHyphens) {
        chars.pop();
        source.pop();
      }
      continue;
    }
    chars.push(" ");
    source.push(r);
  }
  const normalised = normaliseText(chars.join(""));
  const map = normalised.map.map((at, i) => (i === normalised.text.length ? raw.length : source[at]));
  return { text: normalised.text, map };
}

const round4 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000;

export function buildPageText(index: number, items: PdfTextItem[], size: { width: number; height: number }): PageText {
  const { raw, itemOf, offsetOf } = rawOf(items);
  const joined = variantOf(raw, true);
  const kept = variantOf(raw, false);
  const pick = (variant: Variant) => (variant === "joined" ? joined : kept);

  function rectsFor(variant: Variant, start: number, end: number): Rect[] {
    const mapped = pick(variant);
    if (end <= start || start < 0 || end > mapped.text.length) return [];
    const first = mapped.map[start];
    const last = mapped.map[end - 1];
    const spans = new Map<number, [number, number]>();
    for (let r = first; r <= last; r++) {
      if (raw[r] === "\n") continue;
      const n = itemOf[r];
      const span = spans.get(n);
      if (span) span[1] = offsetOf[r];
      else spans.set(n, [offsetOf[r], offsetOf[r]]);
    }
    const lines: { x0: number; x1: number; top: number; h: number }[] = [];
    for (const [n, [a, b]] of spans) {
      const it = items[n];
      const len = it.str.length;
      if (len === 0) continue;
      const x0 = (it.transform[4] + (it.width * a) / len) / size.width;
      const x1 = (it.transform[4] + (it.width * (b + 1)) / len) / size.width;
      const top = (size.height - it.transform[5] - it.height) / size.height;
      const h = it.height / size.height;
      const line = lines[lines.length - 1];
      if (line && Math.abs(line.top - top) < 0.002 && Math.abs(line.h - h) < 0.002) {
        line.x0 = Math.min(line.x0, x0);
        line.x1 = Math.max(line.x1, x1);
      } else {
        lines.push({ x0, x1, top, h });
      }
    }
    return lines.map((l) => [round4(l.x0), round4(l.top), round4(l.x1 - l.x0), round4(l.h)]);
  }

  function convertRange(from: Variant, start: number, end: number, to: Variant): [number, number] {
    const source = pick(from);
    const target = pick(to);
    let s = 0;
    const firstRaw = source.map[Math.min(start, source.text.length)];
    while (s < target.text.length && target.map[s] < firstRaw) s++;
    if (end <= start) return [s, s];
    const lastRaw = source.map[end - 1];
    let e = s;
    while (e < target.text.length && target.map[e] <= lastRaw) e++;
    return [s, e];
  }

  return {
    index,
    width: size.width,
    height: size.height,
    joined,
    kept,
    empty: joined.text.length === 0,
    text: pick,
    rectsFor,
    convertRange,
  };
}
