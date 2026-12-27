/**
 * Loads PDF.js and opens a PDF with it (PLAN part PV, D1 and D2).
 * PDF.js is fetched only when the first PDF opens (a dynamic import, so the main bundle never holds it).
 * Three steps, decided once per session and remembered: a module worker of our own, then PDF.js on the
 * page itself ("main-thread"), then nothing -- the caller shows the old frame and the text tools stay off.
 * No WebAssembly, no helper-file fetches, and the PDF is handed over as bytes, never fetched.
 */
import type { PDFDocumentProxy } from "pdfjs-dist";

type Pdfjs = typeof import("pdfjs-dist");
type PdfWorker = InstanceType<Pdfjs["PDFWorker"]>;
type Mode = "worker" | "main-thread" | "none" | "unknown";

/** Fonts are turned into CSS fonts (it worked under the app's policy in Chromium). One line to flip if a Mac-only font problem shows. */
export const DISABLE_FONT_FACE = false;
/** A refused module worker can stay silent, so a worker that has not answered after this long counts as failed. */
const WORKER_ANSWER_MS = 5000;
/** Errors PDF.js itself raises about the file: the reader answered, so they say nothing about the worker. */
const FILE_ERRORS = new Set([
  "InvalidPDFException",
  "PasswordException",
  "MissingPDFException",
  "FormatError",
  "UnexpectedResponseException",
  "ResponseException",
  "UnknownErrorException",
]);

/** No PDF reader could be started here. The viewer then falls back to the old frame and turns the text tools off. */
export class PdfReaderUnavailableError extends Error {
  constructor(message = "The PDF reader did not start.") {
    super(message);
    this.name = "PdfReaderUnavailableError";
  }
}

/** Why the text of a PDF could not be had: no reader started, PDF.js cannot read the file (damaged, locked), or it could not be fetched from the project. */
export type UnreadableReason = "no-reader" | "cannot-read" | "not-stored";
export function unreadableReason(error: unknown): UnreadableReason {
  if (error instanceof PdfReaderUnavailableError) return "no-reader";
  return isFileError(error) ? "cannot-read" : "not-stored";
}

let mode: Mode = "unknown";
let pdfjsPromise: Promise<Pdfjs> | null = null;
let deciding: Promise<unknown> | null = null;
/** The one PDF.js worker object every document opened in "worker" mode shares. */
let sharedWorker: PdfWorker | null = null;

/** Which way the reader runs: "unknown" until the first PDF has opened. */
export function pdfWorkerMode(): Mode {
  return mode;
}

/** PDF.js, imported once. */
export function loadPdfjs(): Promise<Pdfjs> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist/legacy/build/pdf.min.mjs").catch((error) => {
      pdfjsPromise = null;
      throw error;
    });
  }
  return pdfjsPromise;
}

function openParams(bytes: Uint8Array) {
  // A copy: PDF.js hands the buffer to its worker, which would empty the caller's array.
  return { data: bytes.slice(), disableFontFace: DISABLE_FONT_FACE, useWasm: false, verbosity: 0 };
}

const isFileError = (error: unknown) => error instanceof Error && FILE_ERRORS.has(error.name);

type Attempt = { doc: PDFDocumentProxy } | { fileError: unknown } | { failed: true };

/**
 * Step 1: a module worker of our own. It counts as failed if it cannot be made, reports an error, or says nothing
 * for 5 seconds (any message from it, such as its "ready", stops that clock; a slow first open is not a refusal).
 * One PDF.js worker object is made over the port and handed to every `getDocument`: PDF.js destroys a worker it
 * made itself each time a document is destroyed, and refuses new documents while that happens.
 */
async function tryWorker(pdfjs: Pdfjs, bytes: Uint8Array): Promise<Attempt> {
  let port: Worker;
  let shared: PdfWorker;
  try {
    port = new Worker(new URL("./pdfWorker.ts", import.meta.url), { type: "module" });
    // PDF.js's own types say `port` can only be null; at run time it takes a worker.
    shared = new pdfjs.PDFWorker({ port: port as never });
  } catch {
    return { failed: true };
  }
  const task = pdfjs.getDocument({ ...openParams(bytes), worker: shared });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const refused = new Promise<"refused">((resolve) => {
    port.addEventListener("error", () => resolve("refused"), { once: true });
    port.addEventListener("message", () => clearTimeout(timer), { once: true });
    timer = setTimeout(() => resolve("refused"), WORKER_ANSWER_MS);
  });
  const answered = task.promise.then(
    (doc): Attempt => ({ doc }),
    (error): Attempt => (isFileError(error) ? { fileError: error } : { failed: true }),
  );
  const result = await Promise.race([answered, refused]);
  clearTimeout(timer);
  if (result !== "refused" && !("failed" in result)) {
    sharedWorker = shared;
    return result;
  }
  void task.destroy().catch(() => undefined);
  shared.destroy();
  port.terminate();
  return { failed: true };
}

/** Step 2: PDF.js's own worker code runs on the page (PDF.js uses `globalThis.pdfjsWorker` when it has no worker port). */
async function openOnMainThread(pdfjs: Pdfjs, bytes: Uint8Array): Promise<PDFDocumentProxy> {
  try {
    // Importing the worker file puts its message handler on `globalThis.pdfjsWorker`.
    await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs");
    return await pdfjs.getDocument(openParams(bytes)).promise;
  } catch (error) {
    if (isFileError(error)) {
      mode = "main-thread";
      throw error;
    }
    mode = "none";
    throw new PdfReaderUnavailableError();
  }
}

async function openIn(pdfjs: Pdfjs, how: Exclude<Mode, "unknown" | "none">, bytes: Uint8Array) {
  if (how === "main-thread" || !sharedWorker) return openOnMainThread(pdfjs, bytes);
  return pdfjs.getDocument({ ...openParams(bytes), worker: sharedWorker }).promise;
}

async function decide(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  // PDF.js itself could not be fetched: no reader, but the mode stays open so a later open can try again.
  const pdfjs = await loadPdfjs().catch(() => { throw new PdfReaderUnavailableError(); });
  if (typeof Worker !== "undefined") {
    const attempt = await tryWorker(pdfjs, bytes);
    if ("doc" in attempt) {
      mode = "worker";
      return attempt.doc;
    }
    if ("fileError" in attempt) {
      mode = "worker";
      throw attempt.fileError;
    }
  }
  const doc = await openOnMainThread(pdfjs, bytes);
  mode = "main-thread";
  return doc;
}

/**
 * Opens a PDF from its bytes (the array is copied, never emptied). A file PDF.js cannot read rejects with PDF.js's own
 * error; `PdfReaderUnavailableError` means no reader could start at all. The caller destroys the document when done.
 */
export async function openPdfDocument(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  // The first open decides the mode; opens that arrive meanwhile wait for it instead of starting a second worker.
  while (mode === "unknown" && deciding) await deciding;
  if (mode === "none") throw new PdfReaderUnavailableError();
  if (mode === "unknown") {
    const first = decide(bytes);
    deciding = first.then(() => undefined, () => undefined).then(() => { deciding = null; });
    return first;
  }
  return openIn(await loadPdfjs().catch(() => { throw new PdfReaderUnavailableError(); }), mode, bytes);
}
