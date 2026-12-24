/**
 * Highlights on a PDF (PLAN part PV, D6). A highlight is a record in `research.highlights`: the PDF's
 * asset id, a page, offsets in that page's `joined` text, the text itself and 30 characters of context
 * either side. Nothing is written into the PDF. Opening a PDF never changes these records: a re-found
 * range is used for drawing only.
 */
import type { PdfHighlight, ResearchData } from "../types";
import { isPdfHighlight } from "./highlightShape";
import { NORMALISER_VERSION } from "./normalise";
import type { PageText, Rect } from "./pageText";
import { wholeText } from "../../wholeText";

export const MAX_HIGHLIGHTS_PER_PDF = 500;
export const MAX_HIGHLIGHTS_PER_PROJECT = 2000;
const CONTEXT = 30;

/** The valid highlights of one PDF, in stored order. Elements that fail `isPdfHighlight` are skipped, not removed. */
export function highlightsFor(research: ResearchData | undefined, assetId: string): PdfHighlight[] {
  const all = research?.highlights;
  if (!Array.isArray(all)) return [];
  return all.filter((h) => isPdfHighlight(h) && h.assetId === assetId);
}

export function makeHighlight(
  page: PageText,
  holderId: string,
  assetId: string,
  start: number,
  end: number,
  rects: Rect[],
): PdfHighlight {
  const text = page.joined.text;
  return {
    id: crypto.randomUUID(),
    v: NORMALISER_VERSION,
    assetId,
    holderId,
    page: page.index,
    start,
    end,
    text: text.slice(start, end),
    before: wholeText(text.slice(Math.max(0, start - CONTEXT), start)),
    after: wholeText(text.slice(end, end + CONTEXT)),
    rects: rects.map((r) => [...r] as Rect),
    createdAt: new Date().toISOString(),
  };
}

/** The research with one more highlight, or null when this PDF or the project is at its cap. */
export function addHighlight(research: ResearchData, highlight: PdfHighlight): ResearchData | null {
  const all = Array.isArray(research.highlights) ? research.highlights : [];
  if (all.length >= MAX_HIGHLIGHTS_PER_PROJECT) return null;
  if (all.filter((h) => h?.assetId === highlight.assetId).length >= MAX_HIGHLIGHTS_PER_PDF) return null;
  return { ...research, highlights: [...all, highlight] };
}

export function removeHighlight(research: ResearchData, id: string): ResearchData {
  const all = Array.isArray(research.highlights) ? research.highlights : [];
  return { ...research, highlights: all.filter((h) => h?.id !== id) };
}

/**
 * Where a stored highlight sits on this page now: the old offsets when the text and its context still
 * fit; else the same text found again (the copy whose context matches, else the nearest to the old
 * offsets); else null, and the highlight is simply not drawn.
 */
export function resolveHighlight(
  highlight: PdfHighlight,
  page: PageText,
): { start: number; end: number; how: "offsets" | "refound-with-context" | "refound-text-only" } | null {
  const body = page.joined.text;
  const { text, before, after } = highlight;
  if (!text) return null;
  const contextFits = (at: number) =>
    body.slice(Math.max(0, at - before.length), at) === before && body.slice(at + text.length, at + text.length + after.length) === after;

  if (highlight.v === NORMALISER_VERSION && body.slice(highlight.start, highlight.end) === text && contextFits(highlight.start))
    return { start: highlight.start, end: highlight.end, how: "offsets" };

  const found: number[] = [];
  for (let at = body.indexOf(text); at !== -1; at = body.indexOf(text, at + 1)) found.push(at);
  if (!found.length) return null;
  const nearest = (list: number[]) => list.reduce((best, at) => (Math.abs(at - highlight.start) < Math.abs(best - highlight.start) ? at : best));
  const withContext = found.filter(contextFits);
  const start = withContext.length ? nearest(withContext) : nearest(found);
  return { start, end: start + text.length, how: withContext.length ? "refound-with-context" : "refound-text-only" };
}
