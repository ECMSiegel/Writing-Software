import { describe, expect, it, vi } from "vitest";
import { PDFDocument, PDFPage } from "pdf-lib";
import { exportPdf } from "./index";
import { newProject } from "../../model";

// Where each piece of text was drawn, in drawing order.
async function drawn(code: string): Promise<{ text: string; x: number; y: number }[]> {
  const p = newProject("Code block");
  p.entries[0].content = {
    type: "doc",
    content: [{ type: "codeBlock", content: [{ type: "text", text: code }] }],
  };
  const calls: { text: string; x: number; y: number }[] = [];
  const real = PDFPage.prototype.drawText;
  const spy = vi.spyOn(PDFPage.prototype, "drawText").mockImplementation(function (this: PDFPage, value, options) {
    calls.push({ text: value, x: options?.x ?? 0, y: options?.y ?? 0 });
    return real.call(this, value, options);
  });
  try { await exportPdf(p); } finally { spy.mockRestore(); }
  return calls;
}
const at = (calls: { text: string; x: number; y: number }[], word: string) => {
  const found = calls.find((c) => c.text.includes(word));
  if (!found) throw new Error(`"${word}" was not drawn`);
  return found;
};

describe("PDF export of a code block with several lines", () => {
  it("exports, with each line of the code on its own line", async () => {
    const calls = await drawn("alpha one\nbravo two");
    expect(at(calls, "bravo").y).toBeLessThan(at(calls, "alpha").y);
    expect(at(calls, "bravo").x).toBeCloseTo(at(calls, "alpha").x, 1);
  }, 30_000);

  it("keeps a blank line between two lines of code", async () => {
    const plain = await drawn("alpha\nbravo\ncharlie");
    const gapped = await drawn("alpha\n\ncharlie");
    const lineStep = at(plain, "alpha").y - at(plain, "bravo").y;
    expect(lineStep).toBeGreaterThan(0);
    expect(at(gapped, "alpha").y - at(gapped, "charlie").y).toBeCloseTo(2 * lineStep, 1);
  }, 30_000);

  it("keeps the spaces a line of code starts with", async () => {
    const calls = await drawn("alpha\n    bravo");
    expect(at(calls, "bravo").x).toBeGreaterThan(at(calls, "alpha").x + 1);
  }, 30_000);
});

describe("PDF export of a tab character", () => {
  it("draws a code line that starts with a tab, further right than the line above", async () => {
    const calls = await drawn("alpha\n\tbravo");
    expect(at(calls, "bravo").x).toBeGreaterThan(at(calls, "alpha").x + 1);
  }, 30_000);

  it("draws both words of a paragraph with a tab between them, on the same page", async () => {
    const exportParagraph = async (text: string) => {
      const p = newProject("Tab paragraph");
      p.entries[0].content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] };
      const calls: string[] = [];
      const real = PDFPage.prototype.drawText;
      const spy = vi.spyOn(PDFPage.prototype, "drawText").mockImplementation(function (this: PDFPage, value, options) {
        calls.push(value);
        return real.call(this, value, options);
      });
      try {
        const blob = await exportPdf(p);
        const pages = (await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()))).getPageCount();
        return { drawn: calls.join(""), pages };
      } finally { spy.mockRestore(); }
    };
    const spaced = await exportParagraph("first second");
    const tabbed = await exportParagraph("first\tsecond");
    expect(tabbed.drawn).toContain("first");
    expect(tabbed.drawn).toContain("second");
    expect(tabbed.pages).toBe(spaced.pages);
    expect(tabbed.pages).toBe(1);
  }, 30_000);
});
