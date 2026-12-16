/**
 * Reads the text and printed page labels of a whole PDF (PLAN part PV, D3).
 * The text lives in memory only: a cache keyed by the PDF's asset id, at most 8 documents, oldest first out.
 * It is never written to the project, to disk or to any storage.
 */
import { storage } from "../../storage";
import { openPdfDocument } from "./pdfjs";
import { usableLabels } from "./pageLabels";
import { buildPageText, type DocumentText, type PageText, type PdfTextItem } from "./pageText";

export const MAX_CACHED_DOCUMENTS = 8;
/** Fewer normalised characters per page than this on average: the PDF is a scan or has no real text. */
const MIN_CHARS_PER_PAGE = 20;
/** More than this share of U+FFFD: the text did not decode. */
const MAX_REPLACEMENT_SHARE = 0.1;

export type LoadOptions = {
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
  readBytes?: (projectId: string, assetId: string) => Promise<Uint8Array>;
};

/** Puts the pages of a PDF together as a DocumentText and decides whether it has readable text. */
export function documentTextFromPages(assetId: string, pages: PageText[], labels: string[] | null): DocumentText {
  let chars = 0;
  let broken = 0;
  for (const page of pages) {
    const text = page.joined.text;
    chars += text.length;
    for (const ch of text) if (ch === "�") broken++;
  }
  const hasText = pages.length > 0 && chars / pages.length >= MIN_CHARS_PER_PAGE && broken / chars <= MAX_REPLACEMENT_SHARE;
  return { assetId, pageCount: pages.length, labels, pages, hasText };
}

const defaultReadBytes = (projectId: string, assetId: string) => storage.readPdf(projectId, assetId).then((pdf) => pdf.bytes);

const abortError = () => new DOMException("The PDF text was not read.", "AbortError");

async function readDocumentText(
  projectId: string,
  assetId: string,
  readBytes: NonNullable<LoadOptions["readBytes"]>,
  signal: AbortSignal,
  onProgress: (done: number, total: number) => void,
): Promise<DocumentText> {
  const bytes = await readBytes(projectId, assetId);
  if (signal.aborted) throw abortError();
  const doc = await openPdfDocument(bytes);
  try {
    const labels = usableLabels(await doc.getPageLabels().catch(() => null), doc.numPages);
    const pages: PageText[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      if (signal.aborted) throw abortError();
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const items: PdfTextItem[] = [];
      for (const item of content.items) {
        if (!("str" in item) || typeof item.str !== "string") continue;
        items.push({ str: item.str, hasEOL: item.hasEOL, transform: item.transform, width: item.width, height: item.height, fontFamily: content.styles[item.fontName]?.fontFamily });
      }
      const size = page.getViewport({ scale: 1 });
      pages.push(buildPageText(n - 1, items, { width: size.width, height: size.height }));
      page.cleanup();
      onProgress(n, doc.numPages);
    }
    return documentTextFromPages(assetId, pages, labels);
  } finally {
    await doc.loadingTask.destroy().catch(() => undefined);
  }
}

type Entry = {
  promise: Promise<DocumentText>;
  controller: AbortController;
  /** Callers that gave a signal and are still waiting; `forever` counts callers with no signal, who never cancel. */
  waiting: number;
  forever: boolean;
  listeners: Set<(done: number, total: number) => void>;
};

const cache = new Map<string, Entry>();

function drop(assetId: string, entry: Entry) {
  if (cache.get(assetId) === entry) cache.delete(assetId);
}

/**
 * The text and labels of one stored PDF, read once per session and kept in memory (the same call for the same asset id
 * returns the same promise). Rejects with the error `storage.readPdf` throws for a missing PDF, or with
 * `PdfReaderUnavailableError`. A caller's signal ends that caller's wait; the reading stops only when every caller has left.
 */
export function loadDocumentText(projectId: string, assetId: string, options: LoadOptions = {}): Promise<DocumentText> {
  const { signal, onProgress, readBytes = defaultReadBytes } = options;
  if (signal?.aborted) return Promise.reject(abortError());
  let entry = cache.get(assetId);
  if (entry) {
    cache.delete(assetId); // read again: most recently used goes last
    cache.set(assetId, entry);
  } else {
    const made: Entry = {
      controller: new AbortController(),
      waiting: 0,
      forever: false,
      listeners: new Set(),
      promise: undefined as unknown as Promise<DocumentText>,
    };
    made.promise = readDocumentText(projectId, assetId, readBytes, made.controller.signal, (done, total) =>
      made.listeners.forEach((listener) => listener(done, total)),
    );
    made.promise.catch(() => drop(assetId, made));
    cache.set(assetId, made);
    while (cache.size > MAX_CACHED_DOCUMENTS) {
      // Whoever is still waiting on the leaving entry gets their text; it is just not kept.
      cache.delete(cache.keys().next().value as string);
    }
    entry = made;
  }
  const current = entry;
  if (onProgress) current.listeners.add(onProgress);
  if (!signal) {
    current.forever = true;
    return current.promise;
  }
  current.waiting++;
  return new Promise<DocumentText>((resolve, reject) => {
    const leave = () => {
      current.waiting--;
      if (onProgress) current.listeners.delete(onProgress);
      if (current.waiting <= 0 && !current.forever) {
        current.controller.abort();
        drop(assetId, current);
      }
      reject(abortError());
    };
    signal.addEventListener("abort", leave, { once: true });
    current.promise.then(
      (text) => { signal.removeEventListener("abort", leave); resolve(text); },
      (error) => { signal.removeEventListener("abort", leave); reject(error); },
    );
  });
}

/** Forgets the kept text of one PDF, or of every PDF when no id is given. */
export function forgetDocumentText(assetId?: string): void {
  if (assetId === undefined) cache.clear();
  else cache.delete(assetId);
}
