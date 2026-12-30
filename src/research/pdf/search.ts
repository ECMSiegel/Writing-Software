/**
 * Search inside one PDF (PLAN part PV, D5 and the find bar): both forms of each page's text are compared in
 * folded form (lower case, no Hebrew points or Arabic marks, lam-alef in one order), so case, quotes, spacing,
 * line-end hyphens and pointing do not matter. Pure code: no DOM and no PDF.js.
 */
import { foldedPlaces, foldedText, normaliseText } from "./normalise";
import { labelFor } from "./pageLabels";
import type { DocumentText, PageText, Variant } from "./pageText";

export type SearchHit = { page: number; label: string; variant: Variant; start: number; end: number; snippet: string };

const SNIPPET_REACH = 40;

/** The query as the page text is compared: normalised, then folded. Empty when it holds only spaces. */
function foldedQuery(query: string): string {
  return foldedText(normaliseText(query).text);
}

function hitsInVariant(page: PageText, variant: Variant, folded: string): { variant: Variant; start: number; end: number; raw: number }[] {
  const mapped = page.text(variant);
  const body = foldedText(mapped.text);
  const found: { variant: Variant; start: number; end: number; raw: number }[] = [];
  if (!body.includes(folded)) return found;
  const places = foldedPlaces(mapped.text);
  for (let at = body.indexOf(folded); at !== -1; at = body.indexOf(folded, at + folded.length)) {
    const start = places?.[at] ?? at;
    const end = Math.max(places?.[at + folded.length] ?? at + folded.length, start + 1);
    found.push({ variant, start, end, raw: mapped.map[start] });
  }
  return found;
}

/** Every copy of the query on one page, in page order. A place both forms find is reported once, as the joined form. */
export function searchPageText(page: PageText, query: string): { variant: Variant; start: number; end: number }[] {
  const folded = foldedQuery(query);
  if (!folded) return [];
  const joined = hitsInVariant(page, "joined", folded);
  const seen = new Set(joined.map((h) => h.raw));
  const kept = page.kept === page.joined ? [] : hitsInVariant(page, "kept", folded).filter((h) => !seen.has(h.raw));
  return [...joined, ...kept].sort((a, b) => a.raw - b.raw).map(({ variant, start, end }) => ({ variant, start, end }));
}

function snippetOf(page: PageText, variant: Variant, start: number, end: number): string {
  const text = page.text(variant).text;
  return text.slice(Math.max(0, start - SNIPPET_REACH), Math.min(text.length, end + SNIPPET_REACH)).trim();
}

/** Every copy of the query in the document, page by page. Stops at `limit` hits, and between pages when the signal is aborted. */
export function searchDocument(doc: DocumentText, query: string, options: { signal?: AbortSignal; limit?: number } = {}): SearchHit[] {
  const limit = options.limit ?? Infinity;
  const hits: SearchHit[] = [];
  for (const page of doc.pages) {
    if (options.signal?.aborted || hits.length >= limit) break;
    for (const hit of searchPageText(page, query)) {
      if (hits.length >= limit) break;
      hits.push({ page: page.index, label: labelFor(doc.labels, page.index), snippet: snippetOf(page, hit.variant, hit.start, hit.end), ...hit });
    }
  }
  return hits;
}
