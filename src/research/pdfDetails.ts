import { MAX_ASSET_BYTES } from "../assets/assets";
import { readPdfDetails, type PdfDetails, type PdfWorkerResponse } from "./pdfDetails.worker";

export type { PdfDetails };
/** A damaged PDF can keep pdf-lib busy for a minute or more, so the work runs in a worker that is ended after this long. */
export const PDF_DETAILS_TIMEOUT_MS = 3000;

/** Read the PDF information dictionary without changing the file or fetching remote metadata. */
export async function pdfDetails(bytes: Uint8Array, options: { timeoutMs?: number } = {}): Promise<PdfDetails> {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0 || bytes.length > MAX_ASSET_BYTES)
    throw new Error("PDFs must be 25 MB or smaller.");
  if (bytes[0] !== 0x25 || bytes[1] !== 0x50 || bytes[2] !== 0x44 || bytes[3] !== 0x46 || bytes[4] !== 0x2d)
    throw new Error("Choose a readable PDF file.");
  const unreadable = () => new Error("This PDF could not be read.");
  // No Worker at all (unit tests): read inline. A Worker that cannot be created must never fall back to the main thread.
  if (typeof Worker === "undefined") {
    try { return await readPdfDetails(bytes); } catch { throw unreadable(); }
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
