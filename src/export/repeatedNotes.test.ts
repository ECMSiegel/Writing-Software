import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { entry, newProject } from "../model";
import { apaInput } from "../research/apa/input";
import { formatApa } from "../research/apa/apaEngine";
import type { DocumentSettings, ResearchData } from "../research/types";
import { documentBlocks, type ExportProject } from "./document";
import { projectMarkdown, projectPlainText } from "./textExport";

// Projects made before 0.8.0 can hold one note in several places (a fragment put in twice): every place prints.
const mark = (id: string): JSONContent => ({ type: "footnoteReference", attrs: { id } });
const para = (text: string, ...rest: JSONContent[]): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }, ...rest] });
const book = (id: string, title: string, author: string, year: string) => ({ id, kind: "book" as const, title, authors: [author], year, publisher: "Press" });

function project(sections: JSONContent[][], citationStyle?: "apa", documentSettings: Partial<DocumentSettings> = {}): ExportProject {
  const entries = sections.map((content, i) => ({ ...entry("section", `S${i + 1}`), content: { type: "doc", content } }));
  const research: ResearchData = {
    sources: [book("bird", "Birds", "Bob Bird", "2010"), book("doe", "Deer", "Dan Doe", "2015")],
    notes: [],
    footnotes: [{ id: "n", text: "", sourceId: "bird" }, { id: "k", text: "", sourceId: "doe" }, { id: "x", text: "First" }, { id: "y", text: "Second" }],
    ...(citationStyle && { citationStyle }),
  };
  const made = { ...newProject("Repeats"), entries, order: entries.map((e) => e.id), documentSettings, research } as ExportProject;
  return citationStyle ? { ...made, apa: formatApa(apaInput(made)) } : made;
}
const lines = (p: ExportProject) => documentBlocks(p).blocks.map((b) => b.runs.map((r) => r.text).join(""));

describe("one note in several places", () => {
  it("APA: a citation that joins another in one place still stands in the other", () => {
    const p = project([[para("Alone", mark("n"))], [para("Together", mark("k"), mark("n"), { type: "text", text: "." })]], "apa");
    const printed = ["Alone (Bird, 2010)", "Together (Doe, 2015) (Bird, 2010)."];
    expect(lines(p)).toEqual(printed);
    expect(projectPlainText(p).split("\n")).toEqual(expect.arrayContaining(printed));
    expect(projectMarkdown(p).split("\n")).toEqual(expect.arrayContaining(printed));
  });

  it("APA: a citation that stands twice side by side is not lost", () => {
    expect(lines(project([[para("Twice", mark("n"), mark("n"))]], "apa"))).toEqual(["Twice (Bird, 2010) (Bird, 2010)"]);
  });

  it("Chicago, Restart each section: the note is counted and printed in each section it stands in", () => {
    for (const notes of ["foot", "end"] as const) {
      const p = project([[para("A", mark("x")), para("B", mark("n"))], [para("C", mark("y")), para("D", mark("k"), mark("n")), para("E", mark("n"))]], undefined, { notes, noteNumbering: "per-section" });
      expect(lines(p)).toEqual(["A1", "B2", "C1", "D23", "E3"]);
      const made = documentBlocks(p);
      expect(made.notes.map((n) => [n.id, n.number, n.sectionId === p.order[0] ? 1 : 2])).toEqual([["x", 1, 1], ["n", 2, 1], ["y", 1, 2], ["k", 2, 2], ["n", 3, 2]]);
      const at = made.blocks.flatMap((b) => b.runs).flatMap((r) => (notes === "foot" ? r.footnote : r.endnote) ?? []);
      expect(at).toEqual([1, 2, 3, 4, 5, 5]);
    }
  });

  it("Chicago, Restart each section: \"Ibid.\" never follows a note it does not repeat", () => {
    const made = project([[para("A", mark("x")), para("B", mark("n"))], [para("C", mark("k")), para("D", mark("n")), para("E", mark("k2"))]], undefined, { noteNumbering: "per-section" });
    made.research!.footnotes = [{ id: "x", text: "", sourceId: "bird", locator: "1" }, { id: "n", text: "", sourceId: "bird", locator: "1" }, { id: "k", text: "", sourceId: "doe", locator: "2" }, { id: "k2", text: "", sourceId: "doe", locator: "2" }];
    made.research!.citationPolicy = { scope: "manuscript", repeats: "ibid" };
    const full = (author: string, title: string, year: string, page: string) => `${author}, ${title} (Press, ${year}), ${page}.`;
    const bird = full("Bob Bird", "Birds", "2010", "1"), doe = full("Dan Doe", "Deer", "2015", "2");
    // In the second section the Bird note is printed again, between the two Doe notes.
    expect(documentBlocks(made).notes.map((n) => n.text)).toEqual([bird, "Ibid.", doe, bird, doe]);
  });
});
