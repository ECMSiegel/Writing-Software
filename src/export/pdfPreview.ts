// The PDF the preview window shows. It is built once, here, and Save writes these same bytes.
import { blobBytes } from "./blobBytes";
import type { ExportProject } from "./document";
import { collectAndResolveAssets } from "./exportActions";
import { exportPdfChosen } from "./pdfEngine";

/** `frontPages`: the pages before the body, null when the engine cannot tell. Once `signal` is aborted this
 * rejects with an AbortError, whether the step then running succeeds or fails. */
export async function makePdfPreview(
  project: ExportProject,
  { signal }: { signal: AbortSignal },
): Promise<{ bytes: Uint8Array; frontPages: number | null }> {
  // Neither a step's result nor its failure gets past an abort, so nothing follows it.
  async function step<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } finally {
      signal.throwIfAborted();
    }
  }
  // A frame and the task after it: "Making the PDF" is painted before Classic holds the thread.
  await step(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
  const assets = await step(() => collectAndResolveAssets(project));
  let frontPages: number | null = null;
  const blob = await step(() =>
    exportPdfChosen(project, undefined, assets, undefined, (facts) => (frontPages = facts.frontPages)),
  );
  const bytes = await step(() => blobBytes(blob));
  return { bytes, frontPages };
}
