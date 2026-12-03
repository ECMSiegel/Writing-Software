import { describe, expect, it, vi } from "vitest";
import type { PDFFont, PDFPage } from "pdf-lib";
import type { Inline } from "../document";
import { paginate, type Line } from "./geometry";
import { createNotes } from "./notes";

const font = { widthOfTextAtSize: () => 5 } as unknown as PDFFont;
// 14 words to a line, like a 6.5 inch measure at 10 pt.
const wrap = (runs: Inline[]): Line[] => {
  const words = runs.map((r) => r.text).join("").split(" ").filter(Boolean);
  const out: Line[] = [];
  for (let i = 0; i < words.length; i += 14)
    out.push({ runs: [{ text: words.slice(i, i + 14).join(" ") }], height: 12, notes: [], indent: 0 });
  return out;
};
const words = (count: number) => Array.from({ length: count }, (_, i) => `w${i}`).join(" ");
const setup = (noteWords: number[]) =>
  createNotes(
    noteWords.map((n, i) => ({ number: i + 1, parts: [{ text: words(n) }] })),
    wrap as never,
    (r) => [r],
    () => font,
    72,
    72,
  );
const body = (notes: number[] = []): Line => ({ runs: [{ text: "body" }], height: 24, notes });
const HEIGHT = 648;

describe("long footnotes continue onto the next page", () => {
  it("today's pagination refuses a 900-word note", () => {
    const { noteHeight } = setup([900]);
    expect(() => paginate([body([1])], noteHeight, HEIGHT)).toThrow(/too long/);
  });

  it("splits a 900-word note over two pages, in order, with at least two lines on each side", () => {
    const n = setup([900]);
    const pages = paginate(n.expandLines([body([1]), body(), body()], HEIGHT) as Line[], n.noteHeight, HEIGHT);
    expect(pages.length).toBe(2);
    const shown = pages.map((p) => p.notes.flatMap((id) => n.noteLines(id)));
    expect(shown.every((lines) => lines.length >= 2)).toBe(true);
    const text = shown.flat().map((l) => l.runs.map((r) => r.text).join("")).join(" ");
    expect(text).toBe(`1. ${words(900)}`);
    for (const p of pages) expect(24 * p.lines.length + n.noteHeight(p.notes)).toBeLessThanOrEqual(HEIGHT);
    // The continued part leads the next page, ahead of the body text.
    expect(pages[1].notes.length).toBe(1);
    expect(pages[1].lines.filter((l) => l.runs.length).length).toBe(2);
  });

  it("draws a short rule above the continued part on the next page", () => {
    const n = setup([900]);
    const pages = paginate(n.expandLines([body([1])], HEIGHT) as Line[], n.noteHeight, HEIGHT);
    const drawLine = vi.fn();
    const drawText = vi.fn();
    n.drawNotes({ drawLine, drawText } as unknown as PDFPage, pages[1].notes);
    expect(drawLine).toHaveBeenCalledTimes(1);
    expect(drawLine.mock.calls[0][0].end.x - drawLine.mock.calls[0][0].start.x).toBe(100);
    expect(drawText.mock.calls[0][0]).not.toMatch(/^1\./);
  });

  it("keeps two lines on the last piece even when only one line is left over", () => {
    const per = Math.floor((HEIGHT - 24 - 20) / 12);
    const odd = setup([(per + 1) * 14 - 1]);
    const pages = paginate(odd.expandLines([body([1])], HEIGHT) as Line[], odd.noteHeight, HEIGHT);
    const counts = pages.map((p) => p.notes.flatMap((id) => odd.noteLines(id)).length);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(per + 1);
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(2);
  });

  it("leaves notes that fit untouched", () => {
    const n = setup([40, 60]);
    const lines = [body([1]), body([2]), "break" as const, body()];
    const out = n.expandLines(lines, HEIGHT);
    expect(out).toEqual(lines);
    expect(out[0]).toBe(lines[0]);
  });

  it("cites a long note once even when later lines cite it again", () => {
    const n = setup([900]);
    const pages = paginate(n.expandLines([body([1]), body([1])], HEIGHT) as Line[], n.noteHeight, HEIGHT);
    const all = pages.flatMap((p) => p.notes.flatMap((id) => n.noteLines(id)));
    expect(all.map((l) => l.runs[0].text).join(" ").match(/w0\b/g)).toHaveLength(1);
  });

  it("still refuses a note taller than three pages", () => {
    const n = setup([3000]);
    expect(() => paginate(n.expandLines([body([1])], HEIGHT) as Line[], n.noteHeight, HEIGHT)).toThrow(/too long/);
  });

  it("lays out a line citing a short note and a 900-word note, with both texts once and in order", () => {
    const n = setup([40, 900]);
    const pages = paginate(n.expandLines([body([1, 2]), body(), body()], HEIGHT) as Line[], n.noteHeight, HEIGHT);
    expect(pages.length).toBeGreaterThanOrEqual(2);
    const text = pages
      .flatMap((p) => p.notes.flatMap((id) => n.noteLines(id)))
      .map((l) => l.runs.map((r) => r.text).join(""))
      .join(" ");
    expect(text).toBe(`1. ${words(40)} 2. ${words(900)}`);
  });

  it("lays out a line citing a 330-word note then a 900-word note, with both texts once and in order", () => {
    const n = setup([330, 900]);
    const pages = paginate(n.expandLines([body([1, 2]), body(), body()], HEIGHT) as Line[], n.noteHeight, HEIGHT);
    expect(pages.length).toBeGreaterThanOrEqual(2);
    const text = pages
      .flatMap((p) => p.notes.flatMap((id) => n.noteLines(id)))
      .map((l) => l.runs.map((r) => r.text).join(""))
      .join(" ");
    expect(text).toBe(`1. ${words(330)} 2. ${words(900)}`);
  });

  it("lays out a line citing a 900-word note then a 330-word note, with both texts once", () => {
    const n = setup([330, 900]);
    const pages = paginate(n.expandLines([body([2, 1]), body(), body()], HEIGHT) as Line[], n.noteHeight, HEIGHT);
    expect(pages.length).toBeGreaterThanOrEqual(2);
    const text = pages
      .flatMap((p) => p.notes.flatMap((id) => n.noteLines(id)))
      .map((l) => l.runs.map((r) => r.text).join(""))
      .join(" ");
    const tokens = text.split(" ").filter((t) => /^w\d+$/.test(t));
    expect(tokens).toHaveLength(330 + 900);
    expect(tokens.filter((t) => t === "w899")).toHaveLength(1);
    expect(tokens.filter((t) => t === "w329")).toHaveLength(2);
  });

  it("leaves a note whole when its first piece would hold fewer than two lines", () => {
    const n = setup([900]);
    for (const lineHeight of [608, 620]) {
      const tall: Line = { runs: [{ text: "tall" }], height: lineHeight, notes: [1] };
      const out = n.expandLines([tall], HEIGHT) as Line[];
      expect(out).toHaveLength(1);
      expect(out[0].notes).toEqual([1]);
    }
  });

  it("settles: the same input gives the same pages, with a bounded number of height checks", () => {
    const run = () => {
      const n = setup([900, 30]);
      const spy = vi.fn(n.noteHeight);
      const pages = paginate(
        n.expandLines([body([1]), body([2]), ...Array.from({ length: 60 }, () => body())], HEIGHT) as Line[],
        spy,
        HEIGHT,
      );
      return { shape: pages.map((p) => [p.lines.length, p.notes.length]), calls: spy.mock.calls.length };
    };
    const a = run();
    expect(run()).toEqual(a);
    expect(a.calls).toBeLessThan(2000);
    expect(a.shape.length).toBeGreaterThanOrEqual(3);
  });
});
