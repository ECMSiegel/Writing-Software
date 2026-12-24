import type { ResearchData } from "../research/types";

export function mergeMissingResearch(
  current?: ResearchData,
  snapshot?: ResearchData,
): ResearchData {
  const a = current ?? { sources: [], notes: [], footnotes: [] };
  const b = snapshot ?? { sources: [], notes: [], footnotes: [] };
  return {
    ...a,
    sources: [
      ...a.sources,
      ...b.sources.filter((x) => !a.sources.some((y) => y.id === x.id)),
    ],
    ...(a.pdfs || b.pdfs
      ? { pdfs: [...(a.pdfs ?? []), ...(b.pdfs ?? []).filter((x) => !a.pdfs?.some((y) => y.id === x.id))] }
      : {}),
    ...(a.highlights || b.highlights
      ? { highlights: [...(a.highlights ?? []), ...(b.highlights ?? []).filter((x) => !a.highlights?.some((y) => y.id === x.id))] }
      : {}),
    notes: a.notes,
    footnotes: [
      ...a.footnotes,
      ...b.footnotes.filter((x) => !a.footnotes.some((y) => y.id === x.id)),
    ],
  };
}
