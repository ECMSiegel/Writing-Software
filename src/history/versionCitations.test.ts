import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { VersionContent, numberNotes } from "./VersionPages";
import type { Project } from "../model";
import type { ResearchData } from "../research/types";
import { apaInput } from "../research/apa/input";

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

describe("History version citations", () => {
  it("numberNotes counts every mark with no style, and only the free note under APA", () => {
    expect(numberNotes(version())).toEqual({ c1: 1, n1: 2 });
    expect(numberNotes(version("apa"))).toEqual({ n1: 1 });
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
    expect(out).toContain("<sup data-footnote-id=\"n1\" tabindex=\"0\" role=\"doc-noteref\">1</sup>");
    expect(out).not.toContain("data-footnote-id=\"c1\" tabindex");
    expect(out).not.toContain(">2</sup>");
    expect(out).not.toContain("References");
  });
  it("while the engine has not answered, the citation shows (…)", () => {
    expect(draw(version("apa"))).toContain("(…)");
  });
  it("formats the version's own research, not another project's", async () => {
    const v = version("apa");
    const other = version("apa");
    other.research!.sources[0].authors = ["Pat Different"];
    const { formatApa } = await import("../research/apa/apaEngine");
    const out = draw(v, formatApa(apaInput(v)));
    expect(out).not.toContain("Different");
    expect(draw(other, formatApa(apaInput(other)))).toContain("Different");
  });
});
