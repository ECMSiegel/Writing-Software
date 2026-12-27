import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppContext } from "./context";
import { getAction } from "./registry";

// File > Print used to fail in silence when the PDF could not be made.
vi.mock("../export/pdfEngine", () => ({ exportPdfChosen: vi.fn() }));
vi.mock("../export/exportActions", () => ({ collectAndResolveAssets: vi.fn(async () => new Map()) }));
vi.mock("../native/shell", () => ({ printPdf: vi.fn(), openInPreview: vi.fn() }));

import { exportPdfChosen } from "../export/pdfEngine";
import { openInPreview, printPdf } from "../native/shell";

const exportMock = vi.mocked(exportPdfChosen);
const printMock = vi.mocked(printPdf);
const previewMock = vi.mocked(openInPreview);

function context(title = "A Title") {
  const notify = vi.fn();
  const ctx = { project: { title, entries: [] }, notify } as unknown as AppContext;
  return { ctx, notify };
}

describe("file.print", () => {
  const action = getAction("file.print")!;
  beforeEach(() => {
    exportMock.mockReset();
    printMock.mockReset();
    previewMock.mockReset();
  });

  it("says why when the PDF cannot be made, and prints nothing", async () => {
    const message = "The new PDF engine could not make this PDF. Choose Classic under PDF engine in the Export menu and export again. (compile: boom)";
    exportMock.mockRejectedValue(new Error(message));
    const { ctx, notify } = context();
    await action.run(ctx);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(message);
    expect(printMock).not.toHaveBeenCalled();
  });

  it("keeps the Preview fallback when the PDF is made but the print command fails", async () => {
    exportMock.mockResolvedValue(new Blob([new Uint8Array([37, 80, 68, 70])], { type: "application/pdf" }));
    printMock.mockRejectedValue(new Error("no print command"));
    const { ctx, notify } = context();
    await action.run(ctx);
    expect(previewMock).toHaveBeenCalledTimes(1);
    expect(notify).not.toHaveBeenCalled();
  });

  it("says why when neither the Print panel nor Preview can be used", async () => {
    exportMock.mockResolvedValue(new Blob([new Uint8Array([37, 80, 68, 70])], { type: "application/pdf" }));
    printMock.mockRejectedValue(new Error("no print command"));
    previewMock.mockRejectedValue("That file name cannot be opened."); // the Mac's commands reject with a string
    const { ctx, notify } = context();
    await action.run(ctx);
    expect(notify).toHaveBeenCalledWith("That file name cannot be opened.");
  });

  // `preview_name` (src-tauri/src/shell.rs) takes at most 120 bytes and no leading full stop, for both ways of printing.
  it("gives the Mac a file name it takes, whatever the title is", async () => {
    exportMock.mockResolvedValue(new Blob([new Uint8Array([37, 80, 68, 70])], { type: "application/pdf" }));
    for (const [title, name] of [
      ["a".repeat(200), "a".repeat(116) + ".pdf"],
      ["\u05d0".repeat(100), "\u05d0".repeat(58) + ".pdf"],
      [".hidden notes", "hidden notes.pdf"],
      ["...", "Document.pdf"],
      ["Two\tparts", "Two parts.pdf"],
    ]) {
      printMock.mockClear();
      await action.run(context(title).ctx);
      expect([title, printMock.mock.calls[0][1]]).toEqual([title, name]);
    }
  });
});
