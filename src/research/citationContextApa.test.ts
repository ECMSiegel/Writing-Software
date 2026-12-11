import { describe, expect, it } from "vitest";
import { resolveCitationContext } from "./noteForms";
import type { Project } from "../model";
import type { Footnote, ResearchData } from "./types";

const ref = (id: string) => ({ type: "footnoteReference", attrs: { id } });
const project = (ids: string[], research: ResearchData) =>
  ({
    order: ["s1"],
    entries: [{ id: "s1", kind: "section", content: { type: "doc", content: [{ type: "paragraph", content: ids.map(ref) }] } }],
    research,
  }) as unknown as Pick<Project, "order" | "entries" | "research">;
const sources: ResearchData["sources"] = [
  { id: "a", kind: "book", title: "Alpha Book", authors: ["Ann Author"], publisher: "Press", year: "2020" },
  { id: "b", kind: "book", title: "Beta Book", authors: ["Bea Writer"], publisher: "Press", year: "2021" },
];
const footnotes: Footnote[] = [
  { id: "i1", text: "", sourceId: "a", locator: "4" },
  { id: "n1", text: "A side remark." },
  { id: "i2", text: "", sourceId: "a", locator: "9" },
  { id: "n2", text: "See also", sourceId: "b" },
];
const ids = ["i1", "n1", "i2", "n2"];
const data = (extra: Partial<ResearchData> = {}): ResearchData => ({ sources, notes: [], footnotes, ...extra });

describe("citation context under APA", () => {
  it("numbers only the footnotes, gives in-text marks no entry, and every form is full", () => {
    const context = resolveCitationContext(project(ids, data({ citationStyle: "apa", citationPolicy: { scope: "manuscript", repeats: "ibid" } })));
    expect(Object.keys(context)).toEqual(["n1", "n2"]);
    expect(context.n1).toMatchObject({ number: 1, form: "full", sectionId: "s1" });
    expect(context.n2).toMatchObject({ number: 2, form: "full", sectionId: "s1" });
  });
  it("keeps a stored locator and ignores shortening rules", () => {
    const research = data({
      citationStyle: "apa",
      autoShortNotes: true,
      footnotes: [...footnotes.slice(0, 3), { id: "n2", text: "See also", sourceId: "b", locator: "12", shortened: true }],
    });
    const context = resolveCitationContext(project(ids, research));
    expect(context.n2).toMatchObject({ form: "full", locator: "12" });
  });
  it("a project with no style gives today's context (every mark numbered, forms resolved)", () => {
    const context = resolveCitationContext(project(ids, data({ autoShortNotes: true })));
    expect(Object.keys(context)).toEqual(ids);
    expect(Object.values(context).map((c) => c.number)).toEqual([1, 2, 3, 4]);
    expect(context.i2.form).toBe("short");
    expect(context.i1.form).toBe("full");
  });
  it("an explicit Chicago style equals no style", () => {
    expect(resolveCitationContext(project(ids, data({ citationStyle: "chicago" })))).toEqual(resolveCitationContext(project(ids, data())));
  });
});
