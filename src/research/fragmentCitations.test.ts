import { describe, expect, it } from "vitest";
import type { Project } from "../model";
import { apaInput } from "./apa/input";
import { fragmentApaInput, fragmentCitations, fragmentsAlone } from "./fragmentCitations";
import { resolveCitationContext, sectionReferences } from "./noteForms";
import type { ResearchData } from "./types";

const mark = (id: string) => ({ type: "footnoteReference", attrs: { id } });
const entry = (id: string, kind: "section" | "fragment", ...ids: string[]) => ({
  id, kind, content: { type: "doc", content: ids.map((mid) => ({ type: "paragraph", content: [{ type: "text", text: "Words" }, mark(mid)] })) },
});
const book = (id: string, title: string) => ({ id, kind: "book", title, authors: ["Bob Bird"], year: "2010", publisher: "Press" });
const research = (style?: "apa") => ({
  sources: [book("a", "Birds"), book("b", "Nests")], notes: [], autoShortNotes: true, ...(style && { citationStyle: style }),
  footnotes: [
    { id: "s1", text: "", sourceId: "a" }, { id: "s2", text: "A remark." },
    { id: "f1", text: "", sourceId: "b" }, { id: "f2", text: "Kept." }, { id: "f3", text: "", sourceId: "b" }, { id: "g1", text: "Another." },
  ],
}) as unknown as ResearchData;
const project = (style?: "apa", ...fragments: ReturnType<typeof entry>[]) =>
  ({ order: ["s"], entries: [...fragments, entry("s", "section", "s1", "s2")], research: research(style) }) as unknown as Project;
const shown = (p: Project) => fragmentCitations(sectionReferences(fragmentsAlone(p)), p.research);

describe("the citations and notes of a fragment", () => {
  const own = [entry("f", "fragment", "f1", "f2", "f3", "f2"), entry("g", "fragment", "g1", "lost")];
  it("Chicago: every mark counts from 1 in its own fragment, and a work is short only after the fragment cited it", () => {
    const { f, g } = shown(project(undefined, ...own));
    expect(f.numbers).toEqual({ f1: 1, f2: 2, f3: 3 });
    expect(g.numbers).toEqual({ g1: 1, lost: 2 });
    expect([f.context.f1.form, f.context.f3.form]).toEqual(["full", "short"]);
    expect(f.inline).toBeUndefined();
  });
  it("APA: a citation stands in the text, a note with words takes the number", () => {
    const { f } = shown(project("apa", ...own));
    expect(f.numbers).toEqual({ f2: 1 });
    expect(f.inline).toEqual({ f1: [{ text: "(…)" }], f3: [{ text: "(…)" }] });
  });
  it("a mark an older project shares with a section has its place in each", () => {
    expect(shown(project(undefined, entry("f", "fragment", "s2"))).f.numbers).toEqual({ s2: 1 });
  });
  it("the paper's own question to the engine, its numbers and its list do not know the fragments", () => {
    for (const style of ["apa", undefined] as const)
      for (const fragments of [own, [entry("f", "fragment", "s2", "s1")]]) {
        expect(apaInput(project(style, ...fragments))).toEqual(apaInput(project(style)));
        expect(resolveCitationContext(project(style, ...fragments))).toEqual(resolveCitationContext(project(style)));
      }
  });
  it("the engine is asked about the fragments alone, and only when they cite something under APA", () => {
    expect(fragmentApaInput(project("apa", ...own))).toMatchObject({ sources: [{ id: "b" }], clusters: [{ ids: ["f1"] }, { ids: ["f3"] }] });
    expect(fragmentApaInput(project("apa", entry("g", "fragment", "g1")))).toBeUndefined();
    expect(fragmentApaInput(project("apa"))).toBeUndefined();
    expect(fragmentApaInput(project(undefined, ...own))).toBeUndefined();
  });
});
