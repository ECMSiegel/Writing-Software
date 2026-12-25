let parts: Promise<unknown> | undefined;

/**
 * The code for a complete copy, an import and the file of recovery copies. The first screen does not wait for it, but the
 * page gets it at once, before the worker takes the line: from then on all of it works with no network, whether or not
 * the worker is done and whatever version takes over.
 */
export function lateParts(): Promise<unknown> {
  if (!parts) {
    // A part that cannot be had, now or later, is told of in these words and not in the browser's own.
    addEventListener("vite:preloadError", (event) => {
      event.payload.message = "This part of Writing Software has not loaded -- check the connection, then reload the page";
    });
    parts = Promise.allSettled([
      import("../import/docxImport"), import("../carry/pack"), import("../carry/unpack"), import("./recoveryFile"),
    ]);
  }
  return parts;
}
