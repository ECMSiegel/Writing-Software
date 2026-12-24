import { describe, expect, it, vi } from "vitest";
import type { saveFile, SaveResult } from "../native/saveFile";
import { previewMessage, savePreviewed } from "./savePreview";

const bytes = new Uint8Array([37, 80, 68, 70]);
const answering = (result: SaveResult) => vi.fn<typeof saveFile>(async () => result);
const run = (result: SaveResult) => savePreviewed({ bytes, name: "Essay.pdf", save: answering(result) });

describe("savePreviewed", () => {
  it("hands the very bytes of the preview to the saver, once", async () => {
    const save = answering({ outcome: "saved", path: "/x/Essay.pdf" });
    await savePreviewed({ bytes, name: "Essay.pdf", save });
    expect(save).toHaveBeenCalledTimes(1);
    const [file] = save.mock.calls[0];
    expect(file.data).toBe(bytes);
    expect(file).toMatchObject({ name: "Essay.pdf", type: "application/pdf", filters: [{ name: "PDF", extensions: ["pdf"] }] });
  });

  it("closes and says so when the Mac saved it", async () => {
    expect(await run({ outcome: "saved", path: "/x/Essay.pdf" })).toEqual({ close: true, notice: "PDF saved.", message: null });
  });

  it("closes and says only that a browser was handed it", async () => {
    const answer = await run({ outcome: "handed" });
    expect(answer).toEqual({ close: true, notice: "The PDF was handed to your browser. Your browser decides where it goes.", message: null });
    expect(answer.notice).not.toContain("saved");
  });

  it("stays open when the writer cancels", async () => {
    expect(await run({ outcome: "cancelled" })).toEqual({ close: false, notice: null, message: "Saving was canceled. The preview is still here." });
  });

  it("stays open and gives the reason when it fails", async () => {
    expect(await run({ outcome: "failed", message: "Permission denied (os error 13)" }))
      .toEqual({ close: false, notice: null, message: "The PDF could not be saved: Permission denied (os error 13)" });
  });
});

describe("previewMessage", () => {
  const stale = "You have changed the project since this preview was made. Save PDF saves the pages shown here.";
  it("says nothing while the project is as it was", () => {
    expect(previewMessage({ madeAtRevision: 3, currentRevision: 3, last: null })).toBeNull();
  });
  it("says the pages are older than the project", () => {
    expect(previewMessage({ madeAtRevision: 3, currentRevision: 4, last: null })).toBe(stale);
  });
  it("lets the last thing that happened speak first", () => {
    expect(previewMessage({ madeAtRevision: 3, currentRevision: 4, last: "Saving was canceled." })).toBe("Saving was canceled.");
  });
});
