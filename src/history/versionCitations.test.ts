import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { VersionContent, VersionPages, numberNotes } from "./VersionPages";
import type { Project } from "../model";
import type { ResearchData } from "../research/types";
import { apaInput } from "../research/apa/input";
import { fragmentApaInput } from "../research/fragmentCitations";

const para = (...content: unknown[]) => ({ type: "paragraph", content });
const text = (value: string) => ({ type: "text", text: value });
const mark = (id: string) => ({ type: "footnoteReference", attrs: { id } });
const research = (style?: "apa"): ResearchData =>
  ({
    sources: [{ id: "s1", kind: "book", title: "Reading Well", authors: ["Ngozi Okafor"], year: "2019", publisher: "Press" }],
    notes: [],
    footnotes: [{ id: "c1", text: "", sourceId: "s1" }, { id: "n1", text: "A free remark." }],
    ...(style ? { citationStyle: style } : {}),
  }) as unknown as ResearchData;
const version = (style?: "apa"): Project =>
  ({
    id: "v", title: "Paper", revision: 1, order: ["e1"],
    entries: [{ id: "e1", kind: "section", title: "One", text: "x", content: { type: "doc", content: [para(text("Claim "), mark("c1"), text(" then "), mark("n1"))] } }],
    research: research(style),
  }) as unknown as Project;
const draw = (v: Project, apa?: unknown) => renderToStaticMarkup(createElement(VersionContent, { version: v, apa: apa as never }));

describe("History version pages", () => {
  it("number an APA title page 1 on a Chicago template, and set the number as the editor does", () => {
    const v = { ...version("apa"), templateId: "chicago" };
    const nothing = () => {};
    const out = renderToStaticMarkup(createElement(VersionPages, { version: v, name: "Draft", current: null, onRestore: nothing, onRestoreEntry: nothing, onClose: nothing }));
    expect(out).toMatch(/<div class="page-label" data-page="0" data-position="bottom-right" data-look="apa"[^>]*>1<\/div>/);
  });
  it("draw a section that holds only a picture with no description, not the empty-section line", () => {
    const v = version();
    const picture = { type: "doc", content: [{ type: "image", attrs: { assetId: "a".repeat(64), alt: "" } }] };
    v.entries[0] = { ...v.entries[0], text: "", content: picture };
    v.entries.push({ ...v.entries[0], id: "f1", kind: "fragment", title: "Scrap" });
    const out = draw(v);
    expect(out).not.toContain("waiting for words");
    expect(out.match(/<figure class="doc-image"/g)).toHaveLength(2);
  });
});

describe("History version citations", () => {
  it("numberNotes counts every mark with no style, and only the free note under APA", () => {
    expect(numberNotes(version())).toEqual({ c1: 1, n1: 2 });
    expect(numberNotes(version("apa"))).toEqual({ n1: 1 });
  });
  it("numberNotes counts a note that stands in two places once, where it stands first", () => {
    const v = version();
    v.entries[0].content = { type: "doc", content: [para(mark("c1"), mark("n1")), para(mark("c1"))] } as typeof v.entries[0]["content"];
    expect(numberNotes(v)).toEqual({ c1: 1, n1: 2 });
  });
  it("a version with no style renders exactly as today: both marks numbered, no APA text", () => {
    const out = draw(version());
    expect(out).toContain(">1</sup>");
    expect(out).toContain(">2</sup>");
    expect(out).not.toContain("Okafor, 2019");
    expect(out).toContain("Notes");
    expect(out).not.toContain("References");
  });
  it("an APA version shows the in-text citation, numbers only the free note, and adds no list heading", async () => {
    const v = version("apa");
    const { formatApa } = await import("../research/apa/apaEngine");
    const out = draw(v, formatApa(apaInput(v)));
    expect(out).toContain("(Okafor, 2019)");
    // With what a copy of the mark says of its note, for a paste in another project.
    expect(out).toMatch(/<sup data-footnote-id="n1" data-footnote-from="[0-9a-f]+ [^"]+" tabindex="0" role="doc-noteref">1<\/sup>/);
    expect(out).not.toContain("data-footnote-id=\"c1\" tabindex");
    expect(out).not.toContain(">2</sup>");
    expect(out).not.toContain("References");
  });
  it("while the engine has not answered, the citation shows (…)", () => {
    expect(draw(version("apa"))).toContain("(…)");
  });

  // A fragment is not part of the paper: its marks are counted in it alone, and its notes stand under it.
  const withFragment = (style: "apa" | undefined, ids: { cite: string; note: string }): Project => {
    const v = version(style);
    v.research!.footnotes.push({ id: "c2", text: "", sourceId: "s2" }, { id: "n2", text: "Kept with the scrap." });
    v.research!.sources.push({ id: "s2", kind: "book", title: "Scraps", authors: ["Bob Bird"], year: "2010", publisher: "Press" } as never);
    v.entries.push({ id: "f1", kind: "fragment", title: "Scrap", text: "x", content: { type: "doc", content: [para(text("Moved "), mark(ids.cite), text(". And "), mark(ids.note))] } } as never);
    return v;
  };
  const drawAll = async (v: Project) => {
    const { formatApa } = await import("../research/apa/apaEngine");
    const input = fragmentApaInput(v);
    return renderToStaticMarkup(createElement(VersionContent, { version: v, apa: formatApa(apaInput(v)), fragmentsApa: input && formatApa(input) }))
      .split('<h2 class="reader-heading">Fragments</h2>');
  };
  it("an APA version shows a fragment's citation and its note, and the paper as it was", async () => {
    const [paper, scraps] = await drawAll(withFragment("apa", { cite: "c2", note: "n2" }));
    expect(scraps).toContain("(Bird, 2010)");
    expect(scraps).toContain(">1</sup>");
    expect(scraps).toContain("Kept with the scrap.");
    expect(scraps).not.toContain("?</sup>");
    expect(paper).toBe((await drawAll(version("apa")))[0]);
  });
  it("a version with no style numbers a fragment's notes in it, and lists them under it", async () => {
    const [paper, scraps] = await drawAll(withFragment(undefined, { cite: "c2", note: "n2" }));
    expect(scraps).not.toContain("?</sup>");
    expect(scraps.replace(/<[^>]+>/g, "")).toContain("Moved 1. And 21 Bob Bird, Scraps (Press, 2010).2 Kept with the scrap.");
    expect(paper).toBe((await drawAll(version()))[0]);
  });
  it("a version of an older project, whose fragment shares its marks with the section, shows them in both", async () => {
    for (const style of ["apa", undefined] as const) {
      const [paper, scraps] = await drawAll(withFragment(style, { cite: "c1", note: "n1" }));
      expect(scraps).toContain(style ? "(Okafor, 2019)" : "Ngozi Okafor");
      expect(scraps).toContain("A free remark.");
      expect(paper).toBe((await drawAll(version(style)))[0]);
    }
  });
});
