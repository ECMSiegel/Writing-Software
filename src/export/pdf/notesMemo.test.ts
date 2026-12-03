import { describe, expect, it } from "vitest";
import { createNotes } from "./notes";
import type { PDFFont } from "pdf-lib";
import type { Inline } from "../document";

// MY52c: a footnote is laid out once per export, however many times the page code asks for its lines.
const notes = [{ number: 1, referenceId: 1, parts: [{ text: "A long footnote that the page code asks for many times." }] }];

function setup() {
  let wrapCalls = 0;
  const wrap = (runs: Inline[]) => {
    wrapCalls += 1;
    return [{ runs, height: 12, notes: [] as number[] }];
  };
  const segment = (run: Inline) => [run];
  const font = (() => ({})) as unknown as (run: Inline) => PDFFont;
  const layout = createNotes(notes, wrap, segment, font, 72, 72);
  return { ...layout, calls: () => wrapCalls };
}

describe("footnote line cache", () => {
  it("lays out a note once however often its lines are asked for in one export", () => {
    const { noteLines, noteHeight, calls } = setup();
    for (let i = 0; i < 5; i++) noteLines(1);
    noteHeight([1, 1]);
    expect(calls()).toBe(1);
  });

  it("gives the same lines on every call", () => {
    const { noteLines } = setup();
    const first = noteLines(1).map((line) => line.runs.map((run) => run.text).join(""));
    const again = noteLines(1).map((line) => line.runs.map((run) => run.text).join(""));
    expect(first).toEqual(["1. A long footnote that the page code asks for many times."]);
    expect(again).toEqual(first);
  });

  it("starts from a fresh cache for each export", () => {
    const one = setup();
    one.noteLines(1);
    const two = setup();
    two.noteLines(1);
    expect(one.calls()).toBe(1);
    expect(two.calls()).toBe(1);
  });
});
