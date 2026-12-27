import { vi } from "vitest";
import { decodePDFRawStream, PDFArray, PDFDocument, PDFPage, type PDFRawStream } from "pdf-lib";
import { exportPdf } from "./pdf";

/** The content streams of a PDF's pages as text, without the random suffix pdf-lib puts on font names. */
export function pageStreams(pdf: PDFDocument, pages = pdf.getPages()): string {
  return pages
    .flatMap((page) => {
      const contents = page.node.Contents();
      const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
      return refs.map((ref) => new TextDecoder("latin1").decode(decodePDFRawStream(pdf.context.lookup(ref) as PDFRawStream).decode()));
    })
    .join("\n")
    .replace(/\/([A-Za-z]+)-[0-9]+ /g, "/$1 ");
}

/** Every piece of text exportPdf draws, in drawing order, with its page (0 based), and the number of pages. */
export async function drawnText(...args: Parameters<typeof exportPdf>) {
  const pieces: { text: string; x: number; y: number; size: number; face: string; page: number }[] = [];
  const real = PDFPage.prototype.drawText;
  const spy = vi.spyOn(PDFPage.prototype, "drawText").mockImplementation(function (this: PDFPage, value, options) {
    pieces.push({ text: value, x: options?.x ?? 0, y: options?.y ?? 0, size: options?.size ?? 0, face: options?.font?.name ?? "", page: this.doc.getPages().indexOf(this) });
    return real.call(this, value, options);
  });
  try {
    const blob = await exportPdf(...args);
    return { pieces, count: (await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()))).getPageCount() };
  } finally { spy.mockRestore(); }
}

// Every string drawn on each PDF page, in drawing order (the page label is drawn last).
export async function drawn(p: Parameters<typeof exportPdf>[0]): Promise<string[][]> {
  const { pieces } = await drawnText(p);
  return [...new Set(pieces.map((d) => d.page))].map((page) => pieces.filter((d) => d.page === page).map((d) => d.text));
}
