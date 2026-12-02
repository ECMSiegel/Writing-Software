import { describe, expect, it } from "vitest";
import { endnoteProperties, endnotesFor, footnoteProperties, footnotesFor } from "./docx/notes";
import { createNotes } from "./pdf/notes";
import type { PDFFont } from "pdf-lib";
import type { Inline } from "./document";

const notes = [
  { number: 1, referenceId: 1, parts: [{ text: "First section note." }] },
  { number: 1, referenceId: 2, parts: [{ text: "Second section note." }] },
];

describe("note export formatters", () => {
  it("keeps Word note references distinct when section numbering restarts", () => {
    expect(Object.keys(footnotesFor(notes))).toEqual(["1", "2"]);
    expect(Object.keys(endnotesFor(notes))).toEqual(["1", "2"]);
  });

  it("leaves today's Word footnote properties untouched at the defaults", () => {
    expect(footnoteProperties("continuous")).toBeUndefined();
    expect(footnoteProperties("per-section")).toBeDefined();
    expect(endnoteProperties("continuous")).toBeDefined();
  });

  it("prints the section-local number for a PDF footnote reference", () => {
    const wrap = (runs: Inline[]) => [{ runs, height: 12, notes: [] as number[] }];
    const segment = (run: Inline) => [run];
    const font = (() => ({})) as unknown as (run: Inline) => PDFFont;
    const { noteLines } = createNotes(notes, wrap, segment, font, 72, 72);
    expect(noteLines(2).flatMap((line) => line.runs.map((run) => run.text)).join(""))
      .toBe("1. Second section note.");
  });
});
