import { describe, expect, it } from "vitest";
import { apaInput, apaInputStats } from "./input";
import { apaInputKey } from "./types";
import type { Project } from "../../model";
import type { Footnote, ResearchData } from "../types";

type Node = Record<string, unknown>;
const mark = (id: string): Node => ({ type: "footnoteReference", attrs: { id } });
const text = (value: string): Node => ({ type: "text", text: value });
const para = (...content: Node[]): Node => ({ type: "paragraph", content });
const section = (id: string, ...blocks: Node[]) => ({ id, kind: "section", content: { type: "doc", content: blocks } });
const build = (sections: ReturnType<typeof section>[], research: ResearchData) =>
  ({ order: sections.map((s) => s.id), entries: sections, research }) as unknown as Pick<Project, "order" | "entries" | "research">;
const fn = (id: string, sourceId: string, extra: Partial<Footnote> = {}): Footnote => ({ id, text: "", sourceId, ...extra });
const sources: ResearchData["sources"] = [
  { id: "a", kind: "book", title: "Alpha", authors: ["Ann Author"], year: "2020" },
  { id: "b", kind: "book", title: "Beta", authors: ["Bea Writer"], year: "2021" },
  { id: "c", kind: "book", title: "Gamma", authors: ["Cy Third"], year: "2022" },
];
const research = (footnotes: Footnote[], extra: Partial<ResearchData> = {}): ResearchData => ({
  sources, notes: [], footnotes, citationStyle: "apa", ...extra,
});

describe("apaInput clusters", () => {
  const notes = [fn("a1", "a", { locator: "4" }), fn("b1", "b"), fn("c1", "c", { narrative: true }), fn("a2", "a")];
  it("merges two in-text marks with only spaces between", () => {
    const input = apaInput(build([section("s1", para(text("Claim "), mark("a1"), text(" "), mark("b1"), text(".")))], research(notes)));
    expect(input.clusters).toEqual([
      { ids: ["a1", "b1"], cites: [{ sourceId: "a", locator: "4", narrative: false }, { sourceId: "b", locator: "", narrative: false }] },
    ]);
  });
  it("merges marks that touch", () => {
    const input = apaInput(build([section("s1", para(mark("a1"), mark("b1")))], research(notes)));
    expect(input.clusters.map((c) => c.ids)).toEqual([["a1", "b1"]]);
  });
  it("does not merge across other text", () => {
    const input = apaInput(build([section("s1", para(mark("a1"), text(" and "), mark("b1")))], research(notes)));
    expect(input.clusters.map((c) => c.ids)).toEqual([["a1"], ["b1"]]);
  });
  it("never merges a narrative mark", () => {
    const input = apaInput(build([section("s1", para(mark("a1"), text(" "), mark("c1"), text(" "), mark("b1")))], research(notes)));
    expect(input.clusters.map((c) => c.ids)).toEqual([["a1"], ["c1"], ["b1"]]);
    expect(input.clusters[1].cites[0].narrative).toBe(true);
  });
  it("never merges across paragraphs or sections", () => {
    const input = apaInput(build([section("s1", para(mark("a1")), para(mark("b1"))), section("s2", para(mark("a2")))], research(notes)));
    expect(input.clusters.map((c) => c.ids)).toEqual([["a1"], ["b1"], ["a2"]]);
  });
  it("a footnote between two citations splits them", () => {
    const withNote = [...notes, { id: "n1", text: "A remark." }];
    const input = apaInput(build([section("s1", para(mark("a1"), mark("n1"), mark("b1")))], research(withNote)));
    expect(input.clusters.map((c) => c.ids)).toEqual([["a1"], ["b1"]]);
  });
  it("a note with text and a source is a noteCite, not a cluster; the locator label rides along", () => {
    const withNote = [fn("t1", "a", { text: "See also", locator: "12", locatorLabel: "paragraph" })];
    const input = apaInput(build([section("s1", para(mark("t1"), mark("t1")))], research(withNote)));
    expect(input.clusters).toEqual([]);
    expect(input.noteCites).toEqual([{ id: "t1", cite: { sourceId: "a", locator: "12", narrative: false, locatorLabel: "paragraph" } }]);
  });
  it("an in-text mark carries its locator label", () => {
    const input = apaInput(build([section("s1", para(mark("a1")))], research([fn("a1", "a", { locator: "3", locatorLabel: "chapter" })])));
    expect(input.clusters[0].cites[0]).toEqual({ sourceId: "a", locator: "3", narrative: false, locatorLabel: "chapter" });
  });
});

// Found in 0.8.0: a fragment put in twice left two marks with one id, and one text for both.
describe("apaInput with one mark id in several places", () => {
  const notes = [fn("a1", "a"), fn("b1", "b"), fn("c1", "c")];
  const ids = (...blocks: Node[]) => apaInput(build([section("s1", ...blocks)], research(notes))).clusters.map((c) => c.ids);
  it("cites a mark on its own when it stands alone in one place and beside another in the next", () => {
    expect(ids(para(text("Alone"), mark("b1")), para(text("Together"), mark("a1"), mark("b1"), mark("c1"))))
      .toEqual([["b1"], ["a1"], ["b1"], ["c1"]]);
  });
  it("cites a mark that stands twice side by side on its own", () => {
    expect(ids(para(mark("a1"), mark("a1")))).toEqual([["a1"], ["a1"]]);
  });
  it("keeps a cluster whole that is the same in every place", () => {
    expect(ids(para(mark("a1"), mark("b1")), para(mark("a1"), mark("b1")))).toEqual([["a1", "b1"], ["a1", "b1"]]);
  });
});

describe("apaInput sources and key", () => {
  const notes = [fn("a1", "a"), fn("b1", "b")];
  it("listIds follows bibliographyScope", () => {
    const p = build([section("s1", para(mark("a1")))], research(notes));
    expect(apaInput(p).listIds).toEqual(["a"]);
    expect(apaInput(p, { bibliographyScope: "cited" }).listIds).toEqual(["a"]);
    expect(apaInput(p, { bibliographyScope: "all" }).listIds).toEqual(["a", "b", "c"]);
  });
  it("sources hold the list's sources plus every cited source", () => {
    const p = build([section("s1", para(mark("a1"), text(" x "), mark("b1")))], research(notes));
    expect(apaInput(p).sources.map((s) => s.id)).toEqual(["a", "b"]);
    expect(apaInput(p, { bibliographyScope: "all" }).sources.map((s) => s.id)).toEqual(["a", "b", "c"]);
  });
  it("a text-only edit elsewhere in the section gives an equal key", () => {
    const one = build([section("s1", para(text("Before "), mark("a1"), text(" after.")), para(text("Other")))], research(notes));
    const two = build([section("s1", para(text("Before "), mark("a1"), text(" after, much longer now.")), para(text("Other words entirely")))], research(notes));
    expect(apaInputKey(apaInput(two))).toBe(apaInputKey(apaInput(one)));
  });
  it("adding text between two clustered marks splits the cluster and changes the key", () => {
    const joined = build([section("s1", para(mark("a1"), text(" "), mark("b1")))], research(notes));
    const split = build([section("s1", para(mark("a1"), text(" and "), mark("b1")))], research(notes));
    expect(apaInputKey(apaInput(split))).not.toBe(apaInputKey(apaInput(joined)));
    expect(apaInput(joined).clusters).toHaveLength(1);
    expect(apaInput(split).clusters).toHaveLength(2);
  });
  it("a changed locator or narrative flag changes the key", () => {
    const base = build([section("s1", para(mark("a1")))], research(notes));
    const located = build([section("s1", para(mark("a1")))], research([fn("a1", "a", { locator: "9" }), fn("b1", "b")]));
    const narrative = build([section("s1", para(mark("a1")))], research([fn("a1", "a", { narrative: true }), fn("b1", "b")]));
    expect(apaInputKey(apaInput(located))).not.toBe(apaInputKey(apaInput(base)));
    expect(apaInputKey(apaInput(narrative))).not.toBe(apaInputKey(apaInput(base)));
  });
});

describe("apaInput walks only the edited section again", () => {
  it("200 sections, one edited: one new walk", () => {
    const notes = [fn("a1", "a")];
    const sections = Array.from({ length: 200 }, (_, i) => section(`s${i}`, para(text(`Text ${i} `), mark("a1"))));
    const project = build(sections, research(notes));
    apaInput(project);
    const before = apaInputStats.walks;
    const edited = sections.map((s, i) => (i === 7 ? section("s7", para(text("Changed "), mark("a1"))) : s));
    apaInput(build(edited, research(notes)));
    expect(apaInputStats.walks - before).toBe(1);
    apaInput(project); // the first edition of section 7 is still cached
    expect(apaInputStats.walks - before).toBe(1);
  });
});
