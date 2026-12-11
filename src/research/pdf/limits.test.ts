/** PV-14: the known limits of the PDF tools, each recorded as a test named for the limit. */
import type { JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { entry, newProject } from "../../model";
import { pdfDetails } from "../pdfDetails";
import { acceptPdf } from "../SourceForm";
import { forgetDocumentText, loadDocumentText } from "./documentText";
import { foldForMatch } from "./normalise";
import { buildPageText, type DocumentText, type PdfTextItem } from "./pageText";
import { runQuoteCheck } from "./quoteCheck";
import { matchQuotation, NOTE_OUT_OF_ORDER } from "./quoteMatch";
import { searchDocument, searchPageText } from "./search";
import { emptyPagesPdf, hyphenPdf, paddedPdf, twoColumnRowByRowPdf } from "./testPdfs";

vi.setConfig({ testTimeout: 60000 }); // the first open loads PDF.js; the 25 MB case fills random bytes
afterEach(() => forgetDocumentText());

const MB25 = 25 * 1024 * 1024;
const readerOf = (bytes: Uint8Array) => async () => bytes;
const load = (bytes: Uint8Array) => loadDocumentText("p", "a", { readBytes: readerOf(bytes) });

const SIZE = { width: 600, height: 800 };
const line = (str: string, n: number): PdfTextItem => ({ str, hasEOL: true, transform: [12, 0, 0, 12, 50, 700 - n * 14], width: str.length * 6, height: 12 });
const pageOf = (...lines: string[]) => buildPageText(0, lines.map(line), SIZE);
const docOf = (...lines: string[]): DocumentText => {
  const page = pageOf(...lines);
  return { assetId: "a", pageCount: 1, labels: null, pages: [page], hasText: true };
};

describe("limits of the PDF tools", () => {
  it("scanned PDF (no text recognition): no text, no quote match, no search hits, and the quote check says so", async () => {
    const doc = await load(await emptyPagesPdf(3));
    expect(doc.hasText).toBe(false);
    expect(matchQuotation(doc, { text: "any words at all" }).kind).toBe("no-text");
    expect(searchDocument(doc, "words")).toEqual([]);

    const t = (text: string): JSONContent => ({ type: "text", text });
    const base = newProject("Scan");
    const e1 = {
      ...entry("section", "One"),
      id: "e1",
      content: { type: "doc", content: [{ type: "paragraph", content: [t("He wrote “the archive is open”"), { type: "footnoteReference", attrs: { id: "f1" } }] }] },
    };
    const project = {
      ...base,
      entries: [e1],
      order: ["e1"],
      research: {
        ...base.research!,
        sources: [{ id: "s1", kind: "book" as const, title: "s1", authors: ["Ada"], year: "2020", pdf: { assetId: "a", name: "a.pdf", byteLength: 10 } }],
        footnotes: [{ id: "f1", text: "", sourceId: "s1", locator: "1" }],
      },
    };
    const report = await runQuoteCheck(project, async () => doc);
    expect(report.rows.map((r) => r.result.kind)).toEqual(["no-text"]);
  });

  it("25 MB cap: 25 MB is accepted, one byte more is refused, and the reader refuses a padded file", async () => {
    expect(acceptPdf({ name: "a.pdf", size: MB25, type: "application/pdf" })).toBeNull();
    expect(acceptPdf({ name: "a.pdf", size: MB25 + 1, type: "application/pdf" })).toBe("PDFs must be 25 MB or smaller.");
    await expect(pdfDetails(await paddedPdf(MB25 + 10))).rejects.toThrow(/25 MB/);
  });

  it("Arabic lam-alef: the two spellings fold alike, and a page with one is found by the other, search and quote", () => {
    expect(foldForMatch("السلام").text).toBe(foldForMatch("السالم").text);
    const page = pageOf("السالم");
    expect(searchPageText(page, "السلام")).toHaveLength(1);
    expect(matchQuotation(docOf("السالم"), { text: "السلام" }).kind).toBe("exact");
  });

  it("pointed Hebrew is found by an unpointed query", () => {
    const pointed = "שָׁלוֹם עֲלֵיכֶם";
    expect(searchPageText(pageOf(pointed), "שלום")).toHaveLength(1);
    expect(matchQuotation(docOf(pointed), { text: "שלום עליכם" }).kind).toBe("exact");
  });

  it("two columns drawn row by row: a quotation from one column is not found, and the note says the text may be out of order", async () => {
    const doc = await load(await twoColumnRowByRowPdf());
    const result = matchQuotation(doc, { text: "the first thought of the argument goes on and ends here" });
    expect(result.kind).toBe("not-found");
    expect(result.notes).toContain(NOTE_OUT_OF_ORDER);
  });

  it("a hyphenated file: wellknown and well-known both match", async () => {
    const doc = await load(await hyphenPdf());
    expect(searchDocument(doc, "wellknown").length).toBeGreaterThan(0);
    expect(searchDocument(doc, "well-known").length).toBeGreaterThan(0);
  });
});
