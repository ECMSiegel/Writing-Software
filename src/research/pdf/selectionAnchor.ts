/**
 * Turns a string the writer selected in the PDF's text layer into a place on the page (PLAN part PV, D7):
 * the selected string is normalised and looked up in the page's `joined` text, then its `kept` text.
 * Pure code: no DOM.
 */
import { normaliseText } from "./normalise";
import type { PageText, Variant } from "./pageText";

export type Occurrence = { variant: Variant; start: number; end: number };

/** A line-end hyphen in the selected text: a hyphen, a line end, and a lower-case letter next. */
const LINE_END_HYPHEN = /[-‐‑­]\s*\n\s*(?=\p{Ll})/gu;

/** The ways the selected string may be written on the page: as selected, with a line-end hyphen joined, with it kept. */
function candidates(selected: string): string[] {
  const asSelected = normaliseText(selected).text;
  if (!asSelected) return [];
  const joined = normaliseText(selected.replace(LINE_END_HYPHEN, "")).text;
  const kept = normaliseText(selected.replace(/([-\u2010\u2011])\s*\n\s*(?=\p{Ll})/gu, "$1")).text;
  return [...new Set([asSelected, joined, kept])];
}

function occurrences(text: string, needle: string): number[] {
  const found: number[] = [];
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + 1)) found.push(at);
  return found;
}

/**
 * Where on the page the selected text sits. With several copies, the one whose first rectangle starts nearest `hint`
 * (a point as fractions of the page, origin top left). Null when the page does not hold the text.
 */
export function chooseOccurrence(page: PageText, selected: string, hint: { x: number; y: number } | null): Occurrence | null {
  const wanted = candidates(selected);
  for (const variant of ["joined", "kept"] as const) {
    const text = page.text(variant).text;
    const found: Occurrence[] = [];
    for (const needle of wanted) for (const start of occurrences(text, needle)) found.push({ variant, start, end: start + needle.length });
    if (!found.length) continue;
    found.sort((a, b) => a.start - b.start || b.end - a.end);
    if (!hint || found.length === 1) return found[0];
    const distance = (o: Occurrence) => {
      const first = page.rectsFor(variant, o.start, o.end)[0];
      return first ? Math.hypot(first[0] - hint.x, first[1] - hint.y) : Infinity;
    };
    return found.reduce((best, o) => (distance(o) < distance(best) ? o : best));
  }
  return null;
}
