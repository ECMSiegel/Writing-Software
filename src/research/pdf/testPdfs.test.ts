import { PDFDocument, PDFName } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { emptyPagesPdf, hyphenPdf, labelledPdf, paddedPdf, textPdf, twoColumnRowByRowPdf } from "./testPdfs";

const pagesOf = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPageCount();

describe("test PDFs", () => {
  it("make real PDFs with the asked number of pages", async () => {
    expect(await pagesOf(await textPdf([["a"], ["b", "c"]]))).toBe(2);
    expect(await pagesOf(await hyphenPdf())).toBe(1);
    expect(await pagesOf(await twoColumnRowByRowPdf())).toBe(1);
    expect(await pagesOf(await emptyPagesPdf(3))).toBe(3);
    expect(await pagesOf(await labelledPdf([{ style: "r", pages: 2 }, { style: "D", start: 5, pages: 3 }]))).toBe(5);
  });
  it("write page labels into the catalog", async () => {
    const doc = await PDFDocument.load(await labelledPdf([{ style: "r", pages: 2 }, { style: "D", start: 5, pages: 3 }]));
    expect(doc.catalog.has(PDFName.of("PageLabels"))).toBe(true);
    expect((await PDFDocument.load(await textPdf([["a"]]))).catalog.has(PDFName.of("PageLabels"))).toBe(false);
  });
  it("pad a PDF to at least the asked size and it still opens", async () => {
    const bytes = await paddedPdf(300_000);
    expect(bytes.length).toBeGreaterThanOrEqual(300_000);
    expect(await pagesOf(bytes)).toBe(1);
  });
});
