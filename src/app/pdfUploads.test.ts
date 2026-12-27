import { describe, expect, it, vi } from "vitest";
import { newProject, type Project } from "../model";
import { makePdfUploads } from "./pdfUploads";

vi.mock("../storage", () => ({ storage: { stagePdf: vi.fn(async () => {}) } }));
vi.mock("../assets/pdf", () => ({ createPendingPdf: vi.fn(async () => ({ id: "a1", meta: { byteLength: 3 } })) }));

describe("uploading a PDF", () => {
  // Only a very old or hand-made project has no research: what starts it must start it as the footnote actions do.
  it("starts missing research with short repeat notes on, as adding a footnote would", async () => {
    const current: { current: Project | null } = { current: { ...newProject("Old"), research: undefined } };
    const { uploadPdf } = makePdfUploads({
      run: (action) => action(),
      current,
      mutate: (change) => { current.current = change(current.current!); },
    });
    await uploadPdf(new File([new Uint8Array([1, 2, 3])], "Paper.pdf"));
    expect(current.current!.research!.pdfs).toHaveLength(1);
    expect(current.current!.research!.autoShortNotes).toBe(true);
  });
});
