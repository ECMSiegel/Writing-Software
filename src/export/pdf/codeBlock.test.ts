import { describe, expect, it, vi } from "vitest";
import { PDFPage } from "pdf-lib";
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
