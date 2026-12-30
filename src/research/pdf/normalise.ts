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

// What a letter asks for when no mark follows it, worked out from the rules here when it is first met: a book has a million letters and few different ones.
const PLAIN = 1, SPACE = 2, RULES = 3, JOINS = 4; // stays as it is; a space; all of the rules; a mark, or half a pair
const needs = new Uint8Array(65536);
function needOf(ch: string): number {
  if (/[\p{M}\ud800-\udfff]/u.test(ch)) return JOINS;
  const composed = ch.normalize("NFKC");
  const one = composed.length === 1 ? simple(composed) : "";
  return one === " " ? SPACE : one === ch ? PLAIN : RULES;
}
const needAt = (text: string, at: number): number => needs[text.charCodeAt(at)] || (needs[text.charCodeAt(at)] = needOf(text.charAt(at)));

/** Layer 1: the text shown to the writer. NFKC (ligatures become letters), straight quotes, one hyphen form, one kind of space. */
export function normaliseText(raw: string): Mapped {
  const out: string[] = [];
  const map: number[] = [];
  for (let at = 0; at < raw.length; ) {
    const need = needAt(raw, at);
    if (need <= SPACE && (at + 1 === raw.length || needAt(raw, at + 1) !== JOINS)) {
      if (need === PLAIN || (out.length > 0 && out[out.length - 1] !== " ")) {
        out.push(need === PLAIN ? raw[at] : " ");
        map.push(at);
      }
      at++;
      continue;
    }
    CLUSTER.lastIndex = at;
    const cluster = CLUSTER.exec(raw)![0];
    const start = at;
    at += cluster.length;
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

const ALL_POINTS_AND_MARKS = new RegExp(POINTS_AND_MARKS, "g");
/** The only letters that give those after them another place: a mark that is dropped, the one capital that becomes two letters, a pair of halves. */
const MOVES = new RegExp(`${POINTS_AND_MARKS.source}|[\\u0130\\ud800-\\udfff]`);

/** The text of `foldForMatch` alone, many times faster: every page of a PDF is compared at every search. */
export function foldedText(text: string): string {
  // A whole text in lower case is its letters in lower case one by one, but for a capital sigma that ends a word.
  return text.replaceAll("Σ", "σ").toLowerCase().replace(ALL_POINTS_AND_MARKS, "").replaceAll(LAM + ALEF, ALEF + LAM);
}

/** The map of `foldForMatch`, or null when every letter stays where it is, as on nearly every page. */
export function foldedPlaces(text: string): number[] | null {
  return MOVES.test(text) ? foldForMatch(text).map : null;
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
