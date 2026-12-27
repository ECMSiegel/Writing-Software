import { describe, expect, it } from "vitest";
import { referenceItems } from "../citationStyle";
import { bibliographyItems } from "../bibliography";
import { emptyListText } from "./references";
import type { Project } from "../../model";
import type { ApaFormatted } from "./types";
import type { Source } from "../types";

const sources: Source[] = [
  { id: "b", kind: "book", title: "Bravo", authors: ["Bea Writer"], year: "2021" },
  { id: "j", kind: "journal", title: "Juliet", authors: ["Jo Keats"], year: "2019", journal: "Letters" },
  { id: "a", kind: "book", title: "Alpha", authors: ["Ann Author"], year: "2020" },
  { id: "u", kind: "website", title: "Uncited", authors: ["Una Citer"], year: "2018" },
];
const ref = (id: string) => ({ type: "paragraph", content: [{ type: "footnoteReference", attrs: { id } }] });
const project = {
  order: ["s1"],
  entries: [{ id: "s1", kind: "section", content: { type: "doc", content: [ref("fj"), ref("fb"), ref("fa")] } }],
  research: {
    sources,
    notes: [],
    footnotes: [
      { id: "fj", text: "", sourceId: "j" },
      { id: "fb", text: "", sourceId: "b" },
      { id: "fa", text: "", sourceId: "a" },
    ],
    citationStyle: "apa" as const,
  },
} as unknown as Pick<Project, "order" | "entries" | "research">;
const entry = (id: string, text: string) => ({ id, parts: [{ text }], text });
const apaFor = (ids: string[]): ApaFormatted => ({
  key: "k",
  inText: {},
  inNote: {},
  references: ids.map((id) => entry(id, `ref ${id}`)),
});

describe("referenceItems under Chicago equals bibliographyItems", () => {
  const chicago = { ...project, research: { ...project.research!, citationStyle: undefined } } as typeof project;
  it("an apa result passed to a Chicago project is ignored", () => {
    const settings = { bibliographyOrder: "type" as const, bibliographyScope: "all" as const };
    expect(referenceItems(chicago, settings, apaFor(["a"]))).toEqual(bibliographyItems(chicago, settings));
  });
});

describe("referenceItems under APA", () => {
  const apa = apaFor(["a", "b", "j"]);
  it("author order is the engine's order", () => {
    expect(referenceItems(project, { bibliographyOrder: "author" }, apa)).toEqual(apa.references);
    expect(referenceItems(project, undefined, apa)).toEqual(apa.references);
  });
  it("cited order is first-citation order", () => {
    expect(referenceItems(project, { bibliographyOrder: "cited" }, apa).map((i) => i.id)).toEqual(["j", "b", "a"]);
  });
  it("cited order with scope all puts uncited entries after, in the engine's order", () => {
    const all = apaFor(["a", "b", "j", "u"]);
    expect(referenceItems(project, { bibliographyOrder: "cited", bibliographyScope: "all" }, all).map((i) => i.id)).toEqual(["j", "b", "a", "u"]);
  });
  it("type order is kind headings, then the engine's order inside each", () => {
    const items = referenceItems(project, { bibliographyOrder: "type" }, apa);
    expect(items.map((i) => i.id)).toEqual(["heading:book", "a", "b", "heading:journal", "j"]);
    expect(items[0]).toEqual({ id: "heading:book", text: "Books", parts: [{ text: "Books" }], heading: true });
  });
  it("with no formatted result yet there are no entries", () => {
    expect(referenceItems(project, undefined, undefined)).toEqual([]);
  });
  it("manual full and short citations are never used", () => {
    const manual = { ...project, research: { ...project.research!, sources: sources.map((s) => ({ ...s, manualFull: "HAND", manualShort: "HAND" })) } } as typeof project;
    expect(JSON.stringify(referenceItems(manual, undefined, apa))).not.toContain("HAND");
  });
});

describe("what stands in place of an empty list", () => {
  const asked = { sources: [], listIds: ["a"], clusters: [], noteCites: [] };
  const answer = { key: "k", inText: {}, inNote: {}, references: [] };
  it("says that the list is being formatted, or why it could not be", () => {
    expect(emptyListText(asked, undefined)).toBe("The references are being formatted.");
    expect(emptyListText(asked, { ...answer, failed: "The APA formatting could not be loaded." }))
      .toBe("The references could not be formatted: The APA formatting could not be loaded.");
  });
  it("is not still formatting when the answer is in and has no entry (a source cited in the text only)", () => {
    expect(emptyListText(asked, answer)).toBe("Sources cited in footnotes appear here.");
  });
  it("tells how sources come here only when none is due in the list, and always in a Chicago project", () => {
    for (const input of [undefined, { ...asked, listIds: [] }])
      expect(emptyListText(input, undefined)).toBe("Sources cited in footnotes appear here.");
  });
});
