import { pdfHolderIds } from "../split";
import type { Project } from "../model";
import type { ResearchPdf, Source } from "./types";

/** Ids a split PDF pane can point at: sources (their own PDF) and standalone Research PDFs. */
export function researchPdfHolderIds(p: Project): string[] {
  return pdfHolderIds(p.research);
}
/** PdfPane reads a source's pdf; a standalone PDF is shown through a bare stand-in. */
export function standalonePdfSource(pdf: ResearchPdf | undefined): Source | undefined {
  return pdf ? { id: pdf.id, kind: "book", title: "", authors: [], pdf: { assetId: pdf.assetId, name: pdf.name, byteLength: pdf.byteLength } } : undefined;
}
