import { describe, expect, it } from "vitest";
import type { Project } from "../model";
import type { ProjectSummary } from "../derived/projectIndex";
import { keepPreviousSections, referenceNumbers, sameSectionReferences, sectionReferenceList } from "./useCitations";

const list = (...sections: [string, string[]][]) => sections.map(([sectionId, ids]) => ({ sectionId, ids }));

describe("referenceNumbers", () => {
  it("counts the notes from 1 in the order given", () => {
    expect(referenceNumbers(["a", "b"])).toEqual({ a: 1, b: 2 });
    expect(referenceNumbers([])).toEqual({});
  });
});

describe("sameSectionReferences", () => {
  it("is true for equal lists", () => {
    expect(sameSectionReferences(list(["s1", ["a", "b"]], ["s2", []]), list(["s1", ["a", "b"]], ["s2", []]))).toBe(true);
  });
  it("is false when one note id differs", () => {
    expect(sameSectionReferences(list(["s1", ["a", "b"]]), list(["s1", ["a", "c"]]))).toBe(false);
  });
  it("is false when a section id differs", () => {
    expect(sameSectionReferences(list(["s1", ["a"]]), list(["s2", ["a"]]))).toBe(false);
  });
  it("is false when the length differs", () => {
    expect(sameSectionReferences(list(["s1", ["a"]]), list(["s1", ["a"]], ["s2", []]))).toBe(false);
    expect(sameSectionReferences(list(["s1", ["a"]]), list(["s1", ["a", "b"]]))).toBe(false);
  });
});

describe("keepPreviousSections", () => {
  it("returns the previous list itself when the contents are equal", () => {
    const a = list(["s1", ["a"]]);
    expect(keepPreviousSections(a, list(["s1", ["a"]]))).toBe(a);
  });
  it("returns the new list when one id differs", () => {
    const a = list(["s1", ["a"]]);
    const b = list(["s1", ["b"]]);
    expect(keepPreviousSections(a, b)).toBe(b);
  });
});

describe("sectionReferenceList", () => {
  const project = {
    order: ["s2", "f1", "s1"],
    entries: [
      { id: "s1", kind: "section" },
      { id: "s2", kind: "section" },
      { id: "f1", kind: "fragment" },
    ],
  } as unknown as Project;
  const summary = {
    entries: new Map([
      ["s1", { words: 0, referenceOrder: ["a"] }],
      ["s2", { words: 0, referenceOrder: ["b", "c"] }],
      ["f1", { words: 0, referenceOrder: ["z"] }],
    ]),
  } as unknown as ProjectSummary;
  it("lists only sections, in project order", () => {
    expect(sectionReferenceList(project, summary)).toEqual(list(["s2", ["b", "c"]], ["s1", ["a"]]));
  });
  it("is empty without a project or a summary", () => {
    expect(sectionReferenceList(null, summary)).toEqual([]);
    expect(sectionReferenceList(project, null)).toEqual([]);
  });
});
