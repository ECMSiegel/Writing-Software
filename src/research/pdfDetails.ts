import { inspectPdf } from "../assets/pdf";
import type { PdfDetails, PdfWorkerResponse } from "./pdfDetails.worker";

export type { PdfDetails };
/** A damaged PDF can keep pdf-lib busy for a minute or more, so the work runs in a worker that is ended after this long. */
export const PDF_DETAILS_TIMEOUT_MS = 3000;

/** Read the PDF information dictionary without changing the file or fetching remote metadata. */
export async function pdfDetails(bytes: Uint8Array, options: { timeoutMs?: number } = {}): Promise<PdfDetails> {
  inspectPdf(bytes);
  const unreadable = () => new Error("This PDF could not be read.");
  // No Worker at all (unit tests): read inline. A Worker that cannot be created must never fall back to the main thread.
  if (typeof Worker === "undefined") {
    try { return await (await import("./pdfDetails.worker")).readPdfDetails(bytes); } catch { throw unreadable(); }
  }
  let active: Worker;
  try {
    active = new Worker(new URL("./pdfDetails.worker.ts", import.meta.url), { type: "module" });
  } catch {
    return {};
  }
  return new Promise<PdfDetails>((resolve, reject) => {
    const finish = (settle: () => void) => { clearTimeout(timer); active.terminate(); settle(); };
    const timer = setTimeout(() => finish(() => resolve({})), options.timeoutMs ?? PDF_DETAILS_TIMEOUT_MS);
    active.addEventListener("message", (event: MessageEvent<PdfWorkerResponse>) =>
      finish(() => ("details" in event.data ? resolve(event.data.details) : reject(unreadable()))));
    active.addEventListener("error", () => finish(() => reject(unreadable())));
    active.postMessage({ bytes: bytes.slice() });
  });
}
