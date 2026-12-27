import { PDFDocument, PDFName } from "pdf-lib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectLinear, repeatTo } from "../test/expectLinear";
import { pdfDetails } from "./pdfDetails";

/** A one-page PDF whose XMP metadata packet holds the given text. */
async function pdfWithXmpPacket(text: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.addPage();
  const packet = pdf.context.flateStream(new TextEncoder().encode(text), { Type: PDFName.of("Metadata"), Subtype: PDFName.of("XML") });
  pdf.catalog.set(PDFName.of("Metadata"), pdf.context.register(packet));
  return pdf.save();
}

// A wide span keeps the scaling tests clear of timing noise: linear is about 16x, quadratic about 256x, and the limit is 64x.
// The big packet (1,920 KB) stays under the 2 MB metadata limit, and every timed run checks that the packet was really read.
const XMP_SPAN = { n: 120 * 1024, factor: 16 };

vi.setConfig({ testTimeout: 120_000 }); // expectLinear runs eight timed passes; the 30 s backstop is the hang guard
describe("PDF details", () => {
  it("reads info fields and matches a DOI in metadata text", async () => {
    const pdf = await PDFDocument.create({ updateMetadata: false });
    pdf.addPage();
    pdf.setTitle("  A PDF Title  ");
    pdf.setAuthor("Jane Smith; John Doe");
    pdf.setSubject("doi: 10.1234/abc.def");
    pdf.setCreationDate(new Date("2021-04-03T00:00:00Z"));
    expect(await pdfDetails(await pdf.save())).toEqual({ title: "A PDF Title", authors: ["Jane Smith", "John Doe"], doi: "10.1234/abc.def" });
  });

  it("leaves the year empty when only a creation date exists", async () => {
    const pdf = await PDFDocument.create({ updateMetadata: false });
    pdf.addPage();
    pdf.setTitle("Scanned");
    pdf.setCreationDate(new Date("2021-04-03T00:00:00Z"));
    expect(await pdfDetails(await pdf.save())).toEqual({ title: "Scanned" });
  });

  it("returns no details for an empty-information PDF and rejects invalid or oversized bytes", async () => {
    const pdf = await PDFDocument.create({ updateMetadata: false });
    pdf.addPage();
    expect(await pdfDetails(await pdf.save())).toEqual({});
    await expect(pdfDetails(new Uint8Array([1, 2, 3]))).rejects.toThrow(/PDF/i);
    await expect(pdfDetails(new Uint8Array(25 * 1024 * 1024 + 1))).rejects.toThrow(/25 MB/i);
  });

  it("reads title, creators, publication year and DOI from an XMP packet", async () => {
    const pdf = await PDFDocument.create({ updateMetadata: false });
    pdf.addPage();
    const xmp = `<?xpacket begin=""?><x:xmpmeta xmlns:x="adobe:ns:meta/" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:prism="http://prismstandard.org/namespaces/basic/3.0/"><rdf:RDF><rdf:Description><dc:title><rdf:Alt><rdf:li xml:lang="x-default">Packet &amp; Title</rdf:li></rdf:Alt></dc:title><dc:creator><rdf:Seq><rdf:li>Jane Smith</rdf:li><rdf:li>John Doe</rdf:li></rdf:Seq></dc:creator><prism:publicationDate>2019-05-01</prism:publicationDate><prism:doi>10.1234/packet</prism:doi></rdf:Description></rdf:RDF></x:xmpmeta>`;
    const packet = pdf.context.flateStream(new TextEncoder().encode(xmp), { Type: PDFName.of("Metadata"), Subtype: PDFName.of("XML") });
    pdf.catalog.set(PDFName.of("Metadata"), pdf.context.register(packet));
    expect(await pdfDetails(await pdf.save())).toEqual({ title: "Packet & Title", authors: ["Jane Smith", "John Doe"], doi: "10.1234/packet", year: "2019" });
  });

  it("ignores an XMP packet over the decoded metadata limit", async () => {
    const pdf = await PDFDocument.create({ updateMetadata: false });
    pdf.addPage();
    const packet = pdf.context.flateStream(new TextEncoder().encode(`<xmp><dc:title>Big</dc:title>${"x".repeat(2 * 1024 * 1024 + 1)}</xmp>`), { Type: PDFName.of("Metadata"), Subtype: PDFName.of("XML") });
    pdf.catalog.set(PDFName.of("Metadata"), pdf.context.register(packet));
    expect(await pdfDetails(await pdf.save())).toEqual({});
  });
});

describe("PDF details in a worker", () => {
  const bytes = new TextEncoder().encode("%PDF-1.7\n" + "noise ".repeat(1000));
  afterEach(() => vi.unstubAllGlobals());

  it("gives up after the timeout, ends the worker and returns no details", async () => {
    const worker = { postMessage: vi.fn(), terminate: vi.fn(), addEventListener: vi.fn() };
    vi.stubGlobal("Worker", vi.fn(function () { return worker; }));
    const start = performance.now();
    expect(await pdfDetails(bytes, { timeoutMs: 50 })).toEqual({});
    expect(performance.now() - start).toBeLessThan(2000);
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it("returns the worker's answer and ends the worker", async () => {
    const listeners: Record<string, (event: unknown) => void> = {};
    const worker = {
      postMessage: vi.fn(() => queueMicrotask(() => listeners.message({ data: { details: { title: "From worker" } } }))),
      terminate: vi.fn(),
      addEventListener: (type: string, fn: (event: unknown) => void) => { listeners[type] = fn; },
    };
    vi.stubGlobal("Worker", vi.fn(function () { return worker; }));
    expect(await pdfDetails(bytes)).toEqual({ title: "From worker" });
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it("reports an unreadable PDF when the worker says so", async () => {
    const listeners: Record<string, (event: unknown) => void> = {};
    const worker = {
      postMessage: vi.fn(() => queueMicrotask(() => listeners.message({ data: { unreadable: true } }))),
      terminate: vi.fn(),
      addEventListener: (type: string, fn: (event: unknown) => void) => { listeners[type] = fn; },
    };
    vi.stubGlobal("Worker", vi.fn(function () { return worker; }));
    await expect(pdfDetails(bytes)).rejects.toThrow(/could not be read/i);
  });

  it("scales linearly on a hostile XMP packet of '<dc:title '", async () => {
    await expectLinear(
      async (saved: Uint8Array) => expect(await pdfDetails(saved)).toEqual({ doi: "10.1234/read" }),
      (size) => pdfWithXmpPacket(repeatTo("<dc:title ", size) + " 10.1234/read"),
      XMP_SPAN,
    );
  });

  it("returns no details, and does not read on the main thread, when the Worker cannot be created", async () => {
    vi.stubGlobal("Worker", vi.fn(function () { throw new Error("blocked"); }));
    const pdf = await PDFDocument.create({ updateMetadata: false });
    pdf.addPage();
    pdf.setTitle("Would be read inline");
    expect(await pdfDetails(await pdf.save())).toEqual({});
  });

  it("does not take the year from an XMP creation date", async () => {
    const pdf = await PDFDocument.create({ updateMetadata: false });
    pdf.addPage();
    const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description><xmp:CreateDate>2023-02-01T00:00:00Z</xmp:CreateDate><dc:title>Has Title</dc:title></rdf:Description></rdf:RDF></x:xmpmeta>`;
    const packet = pdf.context.flateStream(new TextEncoder().encode(xmp), { Type: PDFName.of("Metadata"), Subtype: PDFName.of("XML") });
    pdf.catalog.set(PDFName.of("Metadata"), pdf.context.register(packet));
    expect(await pdfDetails(await pdf.save())).toEqual({ title: "Has Title" });
  });

  it("scales linearly on an XMP packet of the same field repeated", async () => {
    await expectLinear(
      async (saved: Uint8Array) => expect(await pdfDetails(saved)).toEqual({ title: "x" }),
      (size) => pdfWithXmpPacket(repeatTo("<dc:title>x</dc:title>", size)),
      XMP_SPAN,
    );
  });
});
