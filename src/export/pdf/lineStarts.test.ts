import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { entry, newProject } from "../../model";
import { defaultDocumentSettings } from "../../research/types";
import type { ExportProject } from "../document";
import { drawnText } from "../pdfParts";

const text = (value: string): JSONContent => ({ type: "text", text: value });
const para = (value: string, attrs?: Record<string, unknown>): JSONContent => ({
  type: "paragraph",
  attrs: { firstLineIndent: "0", ...attrs },
  content: value.split("\n").flatMap((line, i) => [...(i ? [{ type: "hardBreak" }] : []), ...(line ? [text(line)] : [])]),
});
const br: JSONContent = { type: "pageBreak" };

/** Every word drawn, with its place and its page (the first page is 1). */
async function drawn(project: ExportProject) {
  const { pieces, count } = await drawnText(project);
  return { count, calls: pieces.filter((d) => d.text.trim()).map((d) => ({ ...d, page: d.page + 1 })) };
}
function project(...sections: JSONContent[][]): ExportProject {
  const p = newProject("Lines");
  p.entries[0].content = { type: "doc", content: sections[0] };
  for (const content of sections.slice(1)) {
    const next = entry("section", "Next");
    next.content = { type: "doc", content };
    p.entries.push(next);
    p.order.push(next.id);
  }
  return p;
}

describe("Classic keeps the blanks the writer began a line with", () => {
  it("spaces, no-break spaces and a tab", async () => {
    const { calls } = await drawn(project([para("sea\n        wide\n    mine\n\u00A0\u00A0\u00A0\u00A0hard"), para("\ttabbed")]));
    const x = (word: string) => calls.find((c) => c.text === word)!.x;
    const step = x("mine") - x("sea");
    expect(step).toBeGreaterThan(8);
    expect(x("wide") - x("sea")).toBeCloseTo(2 * step, 1);
    expect(x("hard") - x("sea")).toBeCloseTo(step, 1);
    expect(x("tabbed") - x("sea")).toBeCloseTo(step, 1);
  }, 60_000);

  it("but not the blank at which it broke a line itself, justified or not", async () => {
    for (const textAlign of ["left", "justify"]) {
      const { calls } = await drawn(project([para("word ".repeat(60).trim(), { textAlign })]));
      const starts = new Map<number, number>();
      for (const c of calls) if (c.text === "word" && !starts.has(c.y)) starts.set(c.y, c.x);
      expect(starts.size).toBeGreaterThan(2);
      expect(new Set([...starts.values()].map((v) => v.toFixed(1))).size).toBe(1);
    }
  }, 60_000);

  it("justifying a line leaves its opening blanks as wide as they were", async () => {
    const at = async (textAlign: string) =>
      (await drawn(project([para(`    first ${"word ".repeat(60).trim()}`, { textAlign })]))).calls.find((c) => c.text === "first")!.x;
    expect(await at("justify")).toBeCloseTo(await at("left"), 1);
  }, 60_000);
});

describe("Classic prints the blank page two page breaks make", () => {
  const pageOf = (calls: { text: string; page: number }[], word: string) => calls.find((c) => c.text === word)!.page;

  it("two breaks, and three", async () => {
    const two = await drawn(project([para("Dedication"), br, br, para("Chapter")]));
    expect([two.count, pageOf(two.calls, "Chapter")]).toEqual([3, 3]);
    const three = await drawn(project([para("Dedication"), br, br, br, para("Chapter")]));
    expect([three.count, pageOf(three.calls, "Chapter")]).toEqual([4, 4]);
  }, 60_000);

  it("across a section's end, and with its number on it", async () => {
    const p = project([para("Dedication"), br], [br, para("Chapter")]);
    p.documentSettings = { ...defaultDocumentSettings, pageNumbers: true };
    const { count, calls } = await drawn(p);
    expect(count).toBe(3);
    expect(calls.filter((c) => /^\d$/.test(c.text)).map((c) => [c.text, c.page])).toEqual([["1", 1], ["2", 2], ["3", 3]]);
  }, 60_000);

  it("one break, and breaks with nothing after them, are as before", async () => {
    expect((await drawn(project([para("a"), br, para("b")]))).count).toBe(2);
    expect((await drawn(project([para("a"), br, br]))).count).toBe(1);
    expect((await drawn(project([br, para("a")]))).count).toBe(1);
  }, 60_000);

  it("a break the export adds beside the writer's leaves no empty page", async () => {
    // The title page: the writer's break at its end, or at the start of the section after it.
    for (const sections of [[[para("Title"), br], [para("Body")]], [[para("Title")], [br, para("Body")]]]) {
      const p = project(...sections);
      p.templateId = "chicago";
      expect((await drawn(p)).count).toBe(2);
    }
    // Where the body starts.
    for (const sections of [[[para("Front"), br], [para("Body")]], [[para("Front")], [br, para("Body")]]]) {
      const p = project(...sections);
      p.documentSettings = { ...defaultDocumentSettings, frontMatterEnd: p.order[1] };
      expect((await drawn(p)).count).toBe(2);
    }
    // The notes at the end, the bibliography, the contents.
    const p = project([br, { type: "heading", attrs: { level: 1 }, content: [text("Head")] }, { type: "paragraph", content: [text("x"), { type: "footnoteReference", attrs: { id: "n" } }] }, br]);
    p.research = {
      sources: [{ id: "s", kind: "book", title: "A Book", authors: ["Jane Smith"], publisher: "Press", year: "2026" }],
      notes: [],
      footnotes: [{ id: "n", text: "", sourceId: "s" }],
    };
    p.documentSettings = { ...defaultDocumentSettings, notes: "end", toc: true, bibliography: true };
    expect((await drawn(p)).count).toBe(4);
  }, 60_000);
});
