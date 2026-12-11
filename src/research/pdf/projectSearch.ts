/** Search all PDFs of a project (PLAN part PV, D11): one PDF at a time, in the Research panel's order, with caps on the hits. Reads only. */
import type { Project } from "../../model";
import type { DocumentText } from "./pageText";
import { PdfReaderUnavailableError } from "./pdfjs";
import { searchDocument, type SearchHit } from "./search";

export const MAX_HITS_PER_PDF = 200;
export const MAX_HITS_IN_ALL = 1000;

export type SearchGroup = { holderId: string; name: string; hits: SearchHit[]; truncated: boolean; unreadable?: "not-stored" | "no-reader" };

/** Sources with a PDF first (in the panel's order), then standalone PDFs. */
function holders(project: Project): { holderId: string; name: string; assetId: string }[] {
  const research = project.research;
  const fromSources = (research?.sources ?? []).flatMap((s) => (s.pdf ? [{ holderId: s.id, name: s.pdf.name, assetId: s.pdf.assetId }] : []));
  const standalone = (research?.pdfs ?? []).map((p) => ({ holderId: p.id, name: p.name, assetId: p.assetId }));
  return [...fromSources, ...standalone];
}

/** PDFs with hits (or that could not be read) come back as groups, in order. Stops quietly on abort; stops reading at 1,000 hits in all. */
export async function searchProject(
  project: Project,
  loadText: (assetId: string) => Promise<DocumentText>,
  query: string,
  options: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<{ groups: SearchGroup[] }> {
  const { signal, onProgress } = options;
  const groups: SearchGroup[] = [];
  if (query.trim() === "") return { groups };
  const list = holders(project);
  let total = 0;
  for (const [index, { holderId, name, assetId }] of list.entries()) {
    if (signal?.aborted || total >= MAX_HITS_IN_ALL) break;
    try {
      const text = await loadText(assetId);
      if (signal?.aborted) break;
      const room = Math.min(MAX_HITS_PER_PDF, MAX_HITS_IN_ALL - total);
      const found = searchDocument(text, query, { signal, limit: room + 1 });
      const hits = found.slice(0, room);
      total += hits.length;
      if (hits.length > 0) groups.push({ holderId, name, hits, truncated: found.length > room });
    } catch (error) {
      if (signal?.aborted) break;
      groups.push({ holderId, name, hits: [], truncated: false, unreadable: error instanceof PdfReaderUnavailableError ? "no-reader" : "not-stored" });
    }
    onProgress?.(index + 1, list.length);
  }
  return { groups };
}
