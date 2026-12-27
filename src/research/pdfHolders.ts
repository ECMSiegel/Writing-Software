import type { ResearchPdf, Source } from "./types";

/** PdfPane reads a source's pdf; a standalone PDF is shown through a bare stand-in. */
export function standalonePdfSource(pdf: ResearchPdf | undefined): Source | undefined {
  return pdf ? { id: pdf.id, kind: "book", title: "", authors: [], pdf: { assetId: pdf.assetId, name: pdf.name, byteLength: pdf.byteLength } } : undefined;
}
