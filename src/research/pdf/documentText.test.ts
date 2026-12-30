import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString, StandardFonts } from "pdf-lib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { documentTextFromPages, forgetDocumentText, forgetProjectText, loadDocumentText } from "./documentText";
import { buildPageText } from "./pageText";
import { hyphenPdf, labelledPdf, textPdf } from "./testPdfs";

// The first open loads PDF.js, which takes a while on a busy Mac.
vi.setConfig({ testTimeout: 30000 });
afterEach(() => forgetDocumentText());

/** A reader of stored PDFs that hands back the given bytes and counts its calls. */
function reader(bytes: Uint8Array) {
  const calls: string[] = [];
  const readBytes = async (_project: string, assetId: string) => {
    calls.push(assetId);
    return bytes;
  };
  return { calls, readBytes };
}

const SENTENCE = "The quick brown fox jumps over the lazy dog, and then the dog wakes up.";

/** Every page shares one label ("A"), the way a damaged label tree does. */
async function sameLabelPdf(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < 4; i++) pdf.addPage([612, 792]).drawText(SENTENCE, { x: 72, y: 700, size: 12, font });
  const entry = PDFDict.withContext(pdf.context);
  entry.set(PDFName.of("P"), PDFString.of("A"));
  const nums = PDFArray.withContext(pdf.context);
  nums.push(pdf.context.obj(0));
  nums.push(entry);
  const tree = PDFDict.withContext(pdf.context);
  tree.set(PDFName.of("Nums"), nums);
  pdf.catalog.set(PDFName.of("PageLabels"), tree);
  return pdf.save();
}

describe("loadDocumentText", () => {
  it("reads a line-end hyphen both ways", async () => {
    const { readBytes } = reader(await hyphenPdf());
    const doc = await loadDocumentText("p", "hyphen", { readBytes });
    expect(doc.pageCount).toBe(1);
    expect(doc.pages[0].joined.text).toContain("The government of the colony was wellknown to all.");
    expect(doc.pages[0].kept.text).toContain("well-known");
  });

  it("reads each page's text in order", async () => {
    const { readBytes } = reader(await textPdf([["First page words here."], ["Second page words here."]]));
    const doc = await loadDocumentText("p", "two-pages", { readBytes });
    expect(doc.pages.map((page) => page.index)).toEqual([0, 1]);
    expect(doc.pages[0].joined.text).toBe("First page words here.");
    expect(doc.pages[1].joined.text).toBe("Second page words here.");
    expect(doc.pages[0].width).toBeCloseTo(612);
    expect(doc.pages[0].height).toBeCloseTo(792);
  });

  it("reads printed page labels", async () => {
    const bytes = await labelledPdf([{ style: "r", pages: 4 }, { style: "D", start: 201, pages: 3 }]);
    const doc = await loadDocumentText("p", "labelled", { readBytes: reader(bytes).readBytes });
    expect(doc.labels).toEqual(["i", "ii", "iii", "iv", "201", "202", "203"]);
  });

  it("gives no labels for a file with none", async () => {
    const doc = await loadDocumentText("p", "plain", { readBytes: reader(await textPdf([[SENTENCE], [SENTENCE]])).readBytes });
    expect(doc.labels).toBeNull();
  });

  it("gives no labels when every page carries the same one", async () => {
    const doc = await loadDocumentText("p", "same-label", { readBytes: reader(await sameLabelPdf()).readBytes });
    expect(doc.pageCount).toBe(4);
    expect(doc.labels).toBeNull();
  });

  it("says a file with text has some", async () => {
    const text = await loadDocumentText("p", "text", { readBytes: reader(await textPdf([[SENTENCE], [SENTENCE]])).readBytes });
    expect(text.hasText).toBe(true);
  });

  it("reports progress page by page", async () => {
    const seen: [number, number][] = [];
    const bytes = await textPdf([[SENTENCE], [SENTENCE], [SENTENCE]]);
    await loadDocumentText("p", "progress", { readBytes: reader(bytes).readBytes, onProgress: (done, total) => seen.push([done, total]) });
    expect(seen).toEqual([[1, 3], [2, 3], [3, 3]]);
  });

  it("does not empty the bytes it was given", async () => {
    const bytes = await textPdf([[SENTENCE]]);
    const length = bytes.length;
    await loadDocumentText("p", "kept-bytes", { readBytes: reader(bytes).readBytes });
    expect(bytes.length).toBe(length);
  });
});

describe("the text cache", () => {
  it("returns the same promise for the same asset id and reads the PDF once", async () => {
    const { readBytes, calls } = reader(await textPdf([[SENTENCE]]));
    const first = loadDocumentText("p", "same", { readBytes });
    const second = loadDocumentText("p", "same", { readBytes });
    expect(second).toBe(first);
    await first;
    expect(await loadDocumentText("p", "same", { readBytes })).toBe(await first);
    expect(calls).toEqual(["same"]);
  });

  it("reads nine and more PDFs once, however often they are searched", async () => {
    const { readBytes, calls } = reader(await textPdf([[SENTENCE]]));
    for (let round = 0; round < 3; round++) for (let i = 0; i < 12; i++) await loadDocumentText("p", `doc-${i}`, { readBytes });
    expect(calls).toHaveLength(12);
  });

  /** Room for ten PDFs of one such page. */
  const limited = { keepBytes: 10 * buildPageText(0, [{ str: SENTENCE, hasEOL: false, transform: [12, 0, 0, 12, 72, 700], width: 100, height: 12 }], { width: 612, height: 792 }).bytes };

  it("drops the oldest document when more is kept than allowed", async () => {
    const { readBytes, calls } = reader(await textPdf([[SENTENCE]]));
    for (let i = 0; i < 11; i++) await loadDocumentText("p", `doc-${i}`, { readBytes, ...limited });
    expect(calls).toHaveLength(11);
    await loadDocumentText("p", "doc-10", { readBytes, ...limited });
    await loadDocumentText("p", "doc-1", { readBytes, ...limited });
    expect(calls).toHaveLength(11); // the newest and the second oldest are still kept
    await loadDocumentText("p", "doc-0", { readBytes, ...limited });
    expect(calls).toHaveLength(12); // the oldest was dropped and is read again
  });

  it("keeps the document read most recently when it drops one", async () => {
    const { readBytes, calls } = reader(await textPdf([[SENTENCE]]));
    for (let i = 0; i < 10; i++) await loadDocumentText("p", `doc-${i}`, { readBytes, ...limited });
    await loadDocumentText("p", "doc-0", { readBytes, ...limited }); // read again: now the newest
    await loadDocumentText("p", "doc-new", { readBytes, ...limited }); // drops doc-1, not doc-0
    const before = calls.length;
    await loadDocumentText("p", "doc-0", { readBytes, ...limited });
    expect(calls).toHaveLength(before);
    await loadDocumentText("p", "doc-1", { readBytes, ...limited });
    expect(calls).toHaveLength(before + 1);
  });

  it("keeps the last eight documents however long they are", async () => {
    const { readBytes, calls } = reader(await textPdf([[SENTENCE]]));
    for (let i = 0; i < 9; i++) await loadDocumentText("p", `doc-${i}`, { readBytes, keepBytes: 1 });
    for (let i = 1; i < 9; i++) await loadDocumentText("p", `doc-${i}`, { readBytes, keepBytes: 1 });
    expect(calls).toHaveLength(9);
    await loadDocumentText("p", "doc-0", { readBytes, keepBytes: 1 });
    expect(calls).toHaveLength(10);
  });

  it("lets go of what a closed project read, and of nothing else", async () => {
    const { readBytes, calls } = reader(await textPdf([[SENTENCE]]));
    await loadDocumentText("closed", "a", { readBytes });
    await loadDocumentText("open", "b", { readBytes });
    forgetProjectText("closed");
    await loadDocumentText("open", "b", { readBytes });
    expect(calls).toEqual(["a", "b"]);
    await loadDocumentText("closed", "a", { readBytes });
    expect(calls).toEqual(["a", "b", "a"]);
  });

  it("forgets one document, or all of them", async () => {
    const { readBytes, calls } = reader(await textPdf([[SENTENCE]]));
    await loadDocumentText("p", "a", { readBytes });
    await loadDocumentText("p", "b", { readBytes });
    forgetDocumentText("a");
    await loadDocumentText("p", "b", { readBytes });
    expect(calls).toEqual(["a", "b"]);
    await loadDocumentText("p", "a", { readBytes });
    expect(calls).toEqual(["a", "b", "a"]);
    forgetDocumentText();
    await loadDocumentText("p", "a", { readBytes });
    await loadDocumentText("p", "b", { readBytes });
    expect(calls).toEqual(["a", "b", "a", "a", "b"]);
  });

  it("rejects with the reader's error for a missing PDF and tries again next time", async () => {
    let calls = 0;
    const readBytes = async () => {
      calls++;
      throw new Error("This PDF is not stored in this project.");
    };
    await expect(loadDocumentText("p", "gone", { readBytes })).rejects.toThrow("This PDF is not stored in this project.");
    await expect(loadDocumentText("p", "gone", { readBytes })).rejects.toThrow("This PDF is not stored in this project.");
    expect(calls).toBe(2);
  });

  it("lets one caller leave without spoiling the text for another", async () => {
    const { readBytes } = reader(await textPdf([[SENTENCE]]));
    const stop = new AbortController();
    const leaving = loadDocumentText("p", "shared", { readBytes, signal: stop.signal });
    const staying = loadDocumentText("p", "shared", { readBytes });
    stop.abort();
    await expect(leaving).rejects.toMatchObject({ name: "AbortError" });
    expect((await staying).pageCount).toBe(1);
  });

  it("stops reading when the only caller leaves", async () => {
    const { readBytes, calls } = reader(await textPdf([[SENTENCE]]));
    const stop = new AbortController();
    const leaving = loadDocumentText("p", "cancelled", { readBytes, signal: stop.signal });
    stop.abort();
    await expect(leaving).rejects.toMatchObject({ name: "AbortError" });
    await loadDocumentText("p", "cancelled", { readBytes }); // not kept: read again
    expect(calls).toEqual(["cancelled", "cancelled"]);
  });

  it("refuses a caller whose signal has already fired, without reading anything", async () => {
    const stop = new AbortController();
    stop.abort();
    const { readBytes, calls } = reader(await textPdf([[SENTENCE]]));
    await expect(loadDocumentText("p", "late", { readBytes, signal: stop.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(calls).toEqual([]);
  });
});

describe("documentTextFromPages", () => {
  const page = (index: number, str: string) => buildPageText(index, [{ str, hasEOL: false, transform: [12, 0, 0, 12, 72, 700], width: 100, height: 12 }], { width: 612, height: 792 });

  it("has text when pages average 20 characters or more", () => {
    const doc = documentTextFromPages("x", [page(0, "a".repeat(40)), page(1, "")], null);
    expect(doc).toMatchObject({ assetId: "x", pageCount: 2, labels: null, hasText: true });
  });

  it("has no text when pages average under 20 characters", () => {
    expect(documentTextFromPages("x", [page(0, "a".repeat(30)), page(1, ""), page(2, "")], null).hasText).toBe(false);
  });

  it("has no text when more than a tenth of it is U+FFFD", () => {
    const broken = "�".repeat(10) + "a".repeat(60);
    expect(documentTextFromPages("x", [page(0, broken)], null).hasText).toBe(false);
    expect(documentTextFromPages("x", [page(0, "�".repeat(5) + "a".repeat(65))], null).hasText).toBe(true);
  });

  it("has no text when there are no pages", () => {
    expect(documentTextFromPages("x", [], null).hasText).toBe(false);
  });
});
