import { afterEach, describe, expect, it, vi } from "vitest";
import { textPdf } from "./testPdfs";

/** The module afresh, because it remembers the mode that worked. */
async function freshPdfjs() {
  vi.resetModules();
  return import("./pdfjs");
}

// The first open loads PDF.js, which takes a while on a busy Mac.
vi.setConfig({ testTimeout: 30000 });
afterEach(() => vi.unstubAllGlobals());

const NOT_A_PDF = new TextEncoder().encode("this is plainly not a pdf file at all");

/** A stand-in for a worker the web view made but then refuses to run. */
function stubWorker(behaviour: "throws" | "errors" | "silent") {
  class FakeWorker {
    private listeners: Record<string, ((event: unknown) => void)[]> = {};
    constructor() {
      if (behaviour === "throws") throw new Error("Module workers are not allowed here.");
      if (behaviour === "errors") setTimeout(() => (this.listeners.error ?? []).forEach((fn) => fn({ type: "error" })), 0);
    }
    addEventListener(type: string, fn: (event: unknown) => void) { (this.listeners[type] ??= []).push(fn); }
    removeEventListener() {}
    postMessage() {}
    terminate() {}
  }
  vi.stubGlobal("Worker", FakeWorker);
}

/** A worker that really runs PDF.js's worker code (on a message channel in this same process), so mode "worker" can be tested in Node. */
function stubWorkingWorker() {
  class LoopbackWorker {
    private channel = new MessageChannel();
    constructor() {
      const { port1, port2 } = this.channel;
      port1.start();
      // Node-only: do not let the open ports keep the test process alive.
      (port1 as unknown as { unref(): void }).unref();
      (port2 as unknown as { unref(): void }).unref();
      // The far end starts only once it is listening, so a message sent before PDF.js's worker code has loaded waits in the queue.
      void import("pdfjs-dist/legacy/build/pdf.worker.min.mjs").then((module) => {
        (module as unknown as { WorkerMessageHandler: { initializeFromPort(port: unknown): void } }).WorkerMessageHandler.initializeFromPort(port2);
        port2.start();
      });
    }
    addEventListener(type: string, fn: (event: unknown) => void, options?: unknown) {
      (this.channel.port1.addEventListener as (type: string, fn: unknown, options?: unknown) => void)(type, fn, options);
    }
    removeEventListener() {}
    postMessage(message: unknown, transfer?: Transferable[]) { this.channel.port1.postMessage(message, transfer ?? []); }
    terminate() {
      this.channel.port1.close();
      this.channel.port2.close();
    }
  }
  vi.stubGlobal("Worker", LoopbackWorker);
}

describe("worker mode (a stand-in worker that runs PDF.js's worker code)", () => {
  it("opens PDFs in worker mode and reads their text", async () => {
    stubWorkingWorker();
    const { openPdfDocument, pdfWorkerMode } = await freshPdfjs();
    const doc = await openPdfDocument(await textPdf([["Read in the worker."]]));
    expect(pdfWorkerMode()).toBe("worker");
    const text = await (await doc.getPage(1)).getTextContent();
    expect(text.items.map((item) => ("str" in item ? item.str : "")).join("")).toBe("Read in the worker.");
    await doc.loadingTask.destroy();
  });

  it("opens another PDF while the first is still being destroyed, and keeps one open while another is destroyed", async () => {
    stubWorkingWorker();
    const { openPdfDocument, pdfWorkerMode } = await freshPdfjs();
    const a = await openPdfDocument(await textPdf([["First."]]));
    const b = await openPdfDocument(await textPdf([["Second."], ["Page two."]]));
    expect(pdfWorkerMode()).toBe("worker");
    const destroyingA = a.loadingTask.destroy();
    const c = await openPdfDocument(await textPdf([["Third."]]));
    await destroyingA;
    expect(b.numPages).toBe(2);
    expect((await (await b.getPage(2)).getTextContent()).items).toHaveLength(1);
    expect(c.numPages).toBe(1);
    await Promise.all([b.loadingTask.destroy(), c.loadingTask.destroy()]);
  });

  it("answers a PDF that is not a PDF with a plain error and keeps the worker", async () => {
    stubWorkingWorker();
    const { openPdfDocument, pdfWorkerMode, PdfReaderUnavailableError } = await freshPdfjs();
    const failure = await openPdfDocument(NOT_A_PDF).then(() => null, (error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(PdfReaderUnavailableError);
    expect(pdfWorkerMode()).toBe("worker");
  });
});

describe("pdfWorkerMode", () => {
  it("is unknown before the first open", async () => {
    const { pdfWorkerMode } = await freshPdfjs();
    expect(pdfWorkerMode()).toBe("unknown");
  });

  it("is main-thread in Node (no Worker there) once a PDF has opened", async () => {
    const { pdfWorkerMode, openPdfDocument } = await freshPdfjs();
    const doc = await openPdfDocument(await textPdf([["Some text on a page."]]));
    expect(doc.numPages).toBe(1);
    expect(pdfWorkerMode()).toBe("main-thread");
    await doc.loadingTask.destroy();
  });
});

describe("openPdfDocument", () => {
  it("rejects bytes that are not a PDF with a plain error, not the reader-unavailable one", async () => {
    const { openPdfDocument, PdfReaderUnavailableError, pdfWorkerMode } = await freshPdfjs();
    const failure = await openPdfDocument(NOT_A_PDF).then(() => null, (error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(PdfReaderUnavailableError);
    // The reader answered, so it is not "none": a good PDF still opens.
    expect(pdfWorkerMode()).toBe("main-thread");
    const doc = await openPdfDocument(await textPdf([["Still opens."]]));
    expect(doc.numPages).toBe(1);
    await doc.loadingTask.destroy();
  });

  it("leaves the caller's bytes whole", async () => {
    const { openPdfDocument } = await freshPdfjs();
    const bytes = await textPdf([["Bytes stay."]]);
    const length = bytes.length;
    const doc = await openPdfDocument(bytes);
    expect(bytes.length).toBe(length);
    await doc.loadingTask.destroy();
  });

  it("opens two PDFs at once on one decision", async () => {
    const { openPdfDocument, pdfWorkerMode } = await freshPdfjs();
    const [a, b] = await Promise.all([openPdfDocument(await textPdf([["A"]])), openPdfDocument(await textPdf([["B"], ["B2"]]))]);
    expect([a.numPages, b.numPages]).toEqual([1, 2]);
    expect(pdfWorkerMode()).toBe("main-thread");
    await Promise.all([a.loadingTask.destroy(), b.loadingTask.destroy()]);
  });

  it("falls back to the page itself when the worker cannot be made", async () => {
    stubWorker("throws");
    const { openPdfDocument, pdfWorkerMode } = await freshPdfjs();
    const doc = await openPdfDocument(await textPdf([["Fallback text."]]));
    expect(doc.numPages).toBe(1);
    expect(pdfWorkerMode()).toBe("main-thread");
    await doc.loadingTask.destroy();
  });

  it("falls back to the page itself when the worker reports an error", async () => {
    stubWorker("errors");
    const { openPdfDocument, pdfWorkerMode } = await freshPdfjs();
    const doc = await openPdfDocument(await textPdf([["Fallback text."]]));
    expect(doc.numPages).toBe(1);
    expect(pdfWorkerMode()).toBe("main-thread");
    await doc.loadingTask.destroy();
  });

  it("falls back to the page itself when the worker stays silent for 5 seconds", async () => {
    stubWorker("silent");
    const { openPdfDocument, pdfWorkerMode } = await freshPdfjs();
    const started = Date.now();
    const doc = await openPdfDocument(await textPdf([["Fallback text."]]));
    expect(Date.now() - started).toBeGreaterThanOrEqual(4900);
    expect(doc.numPages).toBe(1);
    expect(pdfWorkerMode()).toBe("main-thread");
    await doc.loadingTask.destroy();
  }, 20000);
});

describe("loadPdfjs", () => {
  it("imports PDF.js once and sets no worker address or helper-file address", async () => {
    const { loadPdfjs } = await freshPdfjs();
    const first = await loadPdfjs();
    expect(await loadPdfjs()).toBe(first);
    expect(typeof first.getDocument).toBe("function");
    expect(first.GlobalWorkerOptions.workerPort ?? null).toBeNull();
  });

  it("keeps the font-face switch at its default", async () => {
    const { DISABLE_FONT_FACE } = await freshPdfjs();
    expect(DISABLE_FONT_FACE).toBe(false);
  });
});
