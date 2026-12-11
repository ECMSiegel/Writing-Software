/** Quote check (PLAN part PV, D10): every quotation in the manuscript that cites a source with a PDF, compared with that PDF. Reads only. */
import type { Project } from "../../model";
import type { DocumentText } from "./pageText";
import { PdfReaderUnavailableError } from "./pdfjs";
import { findQuotations, type FoundQuotation } from "./quoteFind";
import { matchQuotation, type QuoteResult } from "./quoteMatch";

export type QuoteRow = { quotation: FoundQuotation; result: QuoteResult | { kind: "unreadable"; reason: "not-stored" | "no-reader" } };
export type QuoteCheckReport = { rows: QuoteRow[]; skipped: number };

/** One row per quotation, in manuscript order. Each PDF is loaded once; a PDF that cannot be read gives "unreadable" rows. Stops quietly on abort. */
export async function runQuoteCheck(
  project: Project,
  loadText: (assetId: string) => Promise<DocumentText>,
  options: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<QuoteCheckReport> {
  const { signal, onProgress } = options;
  const { quotations, skipped } = findQuotations(project);
  const assetIds = [...new Set(quotations.map((q) => q.assetId))];
  const results = new Map<string, (q: FoundQuotation) => QuoteRow["result"]>();
  for (const [index, assetId] of assetIds.entries()) {
    if (signal?.aborted) break;
    try {
      const text = await loadText(assetId);
      if (signal?.aborted) break;
      results.set(assetId, (q) => matchQuotation(text, { text: q.text, locator: q.locator }));
    } catch (error) {
      if (signal?.aborted) break;
      const reason = error instanceof PdfReaderUnavailableError ? "no-reader" : "not-stored";
      results.set(assetId, () => ({ kind: "unreadable", reason }));
    }
    onProgress?.(index + 1, assetIds.length);
  }
  const rows: QuoteRow[] = [];
  for (const quotation of quotations) {
    const result = results.get(quotation.assetId)?.(quotation);
    if (result) rows.push({ quotation, result });
  }
  return { rows, skipped };
}
