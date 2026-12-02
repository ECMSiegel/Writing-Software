import { PDFDocument, PDFName, PDFRawStream, PDFStream, decodePDFRawStream } from "pdf-lib";
import { normalizeDoi } from "./identifiers";
import { scanXml, xmlUnescape } from "./xmlScan";

export type PdfDetails = { title?: string; authors?: string[]; doi?: string; year?: string };
export type PdfWorkerRequest = { bytes: Uint8Array };
export type PdfWorkerResponse = { details: PdfDetails } | { unreadable: true };

const clean = (value: string | undefined) => value?.replace(/\s+/g, " ").trim() || undefined;
const XMP_TAGS = new Set(["dc:title", "dc:creator", "prism:publicationdate", "dc:date", "dc:identifier"]);
/** One forward pass over the XMP packet: the values of the tags we read, list items split out. Unknown tags are dropped. */
function xmpTags(xml: string): Map<string, string[]> {
  const found = new Map<string, string[]>();
  let capture: { tag: string; whole: string[]; items: string[]; item: string[] | null } | null = null;
  scanXml(xml, {
    open(name) {
      if (!capture) {
        if (XMP_TAGS.has(name)) capture = { tag: name, whole: [], items: [], item: null };
      } else if (name === "rdf:li") capture.item = [];
    },
    close(name) {
      if (!capture) return;
      if (name === "rdf:li" && capture.item) { capture.items.push(capture.item.join("")); capture.item = null; }
      else if (name === capture.tag) {
        const raw = capture.items.length ? capture.items : [capture.whole.join("")];
        const values = raw.map((value) => clean(value)).filter((value): value is string => !!value);
        const list = found.get(name);
        if (list) list.push(...values); else found.set(name, values);
        capture = null;
      }
    },
    text(value, cdata) {
      if (!capture) return;
      const piece = cdata ? value : xmlUnescape(value);
      capture.whole.push(piece);
      capture.item?.push(piece);
    },
  });
  return found;
}

function metadataPacket(pdf: PDFDocument): string {
  try {
    const stream = pdf.catalog.lookupMaybe(PDFName.of("Metadata"), PDFStream);
    if (!(stream instanceof PDFRawStream) || stream.getContentsSize() > 2 * 1024 * 1024) return "";
    const decoded = decodePDFRawStream(stream);
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (!decoded.isEmpty) {
      const chunk = decoded.getBytes(Math.min(64 * 1024, 2 * 1024 * 1024 - total + 1));
      if (!chunk.length) break;
      total += chunk.byteLength;
      if (total > 2 * 1024 * 1024) return "";
      chunks.push(new Uint8Array(chunk));
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return new TextDecoder().decode(bytes);
  } catch {
    return "";
  }
}

/** Reads the details; throws when the file cannot be parsed. This is the slow part, so it runs in a worker. */
export async function readPdfDetails(bytes: Uint8Array): Promise<PdfDetails> {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const info = <T,>(read: () => T): T | undefined => {
    try { return read(); } catch { return undefined; }
  };
  const xmp = metadataPacket(pdf);
  const tags = xmpTags(xmp);
  const xmpValues = (tag: string) => tags.get(tag.toLowerCase()) ?? [];
  const title = clean(info(() => pdf.getTitle())) ?? xmpValues("dc:title")[0];
  const authorText = clean(info(() => pdf.getAuthor()));
  const authors = authorText?.split(/[;\n\r]+/).map(clean).filter((value): value is string => !!value) ?? xmpValues("dc:creator");
  const xmpDate = xmpValues("prism:publicationDate")[0] ?? xmpValues("dc:date")[0];
  const year = xmpDate?.match(/\b\d{4}\b/)?.[0];
  const metadataText = [title, info(() => pdf.getSubject()), info(() => pdf.getKeywords()), xmp, ...xmpValues("dc:identifier")].filter(Boolean).join(" ");
  const doiMatch = metadataText.match(/10\.\d{4,9}\/[\-._;()/:A-Z0-9]+/i)?.[0]?.replace(/[),.;]+$/, "");
  const doi = doiMatch ? normalizeDoi(doiMatch) ?? undefined : undefined;
  return {
    ...(title ? { title } : {}),
    ...(authors?.length ? { authors } : {}),
    ...(doi ? { doi } : {}),
    ...(year ? { year } : {}),
  };
}

// Worker entry: answer one request, then the caller ends this worker.
const workerScope = globalThis as unknown as {
  document?: unknown;
  addEventListener?: (type: "message", listener: (event: MessageEvent<PdfWorkerRequest>) => void) => void;
  postMessage?: (message: PdfWorkerResponse) => void;
};
if (typeof workerScope.document === "undefined" && workerScope.addEventListener && workerScope.postMessage) {
  workerScope.addEventListener("message", (event) => {
    readPdfDetails(event.data.bytes).then(
      (details) => workerScope.postMessage!({ details }),
      () => workerScope.postMessage!({ unreadable: true }),
    );
  });
}
