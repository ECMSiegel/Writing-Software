import { expect, it, vi } from "vitest";
import type { PDFFont, PDFPage } from "pdf-lib";
import { createNotes } from "./notes";

it("footnotes start at the bottom margin and the left margin, not the left margin for both", () => {
  const font = { widthOfTextAtSize: () => 5 } as unknown as PDFFont;
  const wrap = (runs: { text: string }[]) => [{ runs, indent: 0 }] as never;
  const { drawNotes } = createNotes(
    [{ number: 1, parts: [{ text: "Note" }] }],
    wrap,
    (r) => [r],
    () => font,
    144,
    72,
  );
  const drawLine = vi.fn();
  const drawText = vi.fn();
  drawNotes({ drawLine, drawText } as unknown as PDFPage, [1]);
  // Rule above the notes: starts at x = left margin, and sits just above the bottom margin.
  const rule = drawLine.mock.calls[0][0];
  expect(rule.start.x).toBe(144);
  expect(rule.start.y).toBeLessThan(72 + 60);
  expect(rule.start.y).toBeGreaterThan(72);
  expect(drawText.mock.calls[0][1].x).toBe(144);
});
