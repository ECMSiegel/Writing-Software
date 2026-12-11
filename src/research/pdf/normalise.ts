/**
 * The two text layers the PDF tools compare with (PLAN part PV, D5).
 * Layer 1 (normaliseText) is what the writer could read; layer 2 (foldForMatch) is only for comparing.
 * Both keep a back-pointer from every output character to the input character it came from.
 */

/** Bump when a rule below changes: saved highlight offsets are only trusted for the version that made them. */
export const NORMALISER_VERSION = 1;

/** `map.length === text.length + 1`; `map[i]` is where `text[i]` came from in the input; the last entry is the input length. */
export type Mapped = { text: string; map: number[] };

const REMOVED = /[­​-‍⁠﻿]/;
const SINGLE_QUOTES = /[‘’‚‛′‵‹›]/;
const DOUBLE_QUOTES = /[“”„‟«»″‶]/;
const DASHES = /[‐-―−﹘﹣－]/;
const SPACES = /[\s   -   　]/;
const CLUSTER = /[\s\S]\p{M}*/gu;

/** One normalised character: "" means drop it. */
function simple(ch: string): string {
  if (REMOVED.test(ch)) return "";
  if (SPACES.test(ch)) return " ";
  if (SINGLE_QUOTES.test(ch)) return "'";
  if (DOUBLE_QUOTES.test(ch)) return "\"";
  if (DASHES.test(ch)) return "-";
  return ch;
}

/** Layer 1: the text shown to the writer. NFKC (ligatures become letters), straight quotes, one hyphen form, one kind of space. */
export function normaliseText(raw: string): Mapped {
  const out: string[] = [];
  const map: number[] = [];
  for (const match of raw.matchAll(CLUSTER)) {
    const cluster = match[0];
    const start = match.index ?? 0;
    const composed = cluster.replace(/[\u2033\u2036]/g, "\"").normalize("NFKC"); // NFKC would split a double prime into two single ones
    const oneToOne = composed.length === cluster.length;
    for (let k = 0; k < composed.length; k++) {
      const piece = simple(composed[k]);
      if (piece === "") continue;
      if (piece === " " && (out.length === 0 || out[out.length - 1] === " ")) continue;
      out.push(piece);
      map.push(start + (oneToOne ? k : 0));
    }
  }
  if (out[out.length - 1] === " ") {
    out.pop();
    map.pop();
  }
  map.push(raw.length);
  return { text: out.join(""), map };
}

const POINTS_AND_MARKS = /[֑-ׇً-ٰٟ]/;
const LAM = "ل";
const ALEF = "ا";

/** Layer 2: for comparing only. Lower case, no Hebrew points or Arabic marks, and lam-alef written as alef-lam (PDF.js swaps that pair). */
export function foldForMatch(text: string): Mapped {
  const out: string[] = [];
  const map: number[] = [];
  let at = 0;
  for (const ch of text) {
    const source = at;
    at += ch.length;
    if (POINTS_AND_MARKS.test(ch)) continue;
    for (const lower of ch.toLowerCase()) {
      out.push(lower);
      // One map entry per UTF-16 unit, so map.length stays text.length + 1 for characters outside the BMP.
      for (let k = 0; k < lower.length; k++) map.push(source);
    }
  }
  for (let i = 0; i + 1 < out.length; i++) {
    if (out[i] === LAM && out[i + 1] === ALEF) {
      out[i] = ALEF;
      out[i + 1] = LAM;
      i++;
    }
  }
  map.push(text.length);
  return { text: out.join(""), map };
}

const WORD = /[\p{L}\p{N}\p{M}]+(?:['’-][\p{L}\p{N}\p{M}]+)*/gu;

/** Words of letters, digits and marks, with inner apostrophes and hyphens. Words come back lower case; offsets are into the input. */
export function tokenise(text: string): { word: string; start: number; end: number }[] {
  const words: { word: string; start: number; end: number }[] = [];
  for (const match of text.matchAll(WORD)) {
    const start = match.index ?? 0;
    words.push({ word: match[0].toLowerCase(), start, end: start + match[0].length });
  }
  return words;
}
