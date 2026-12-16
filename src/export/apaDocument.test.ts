import { beforeAll, describe, expect, it, vi } from "vitest";
import { entry, newProject } from "../model";
import { defaultDocumentSettings, type Footnote, type ResearchData } from "../research/types";
import type { ExportProject, Block } from "./document";
import { documentBlocks } from "./document";
import { createExportFixture } from "./export-fixtures";

// The real engine runs here (no Worker in the unit tests: the runner loads it on the main thread).
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
const asked = vi.hoisted(() => ({ calls: 0 }));
vi.mock("../research/apa/runner", async (original) => {
  const real = await original<typeof import("../research/apa/runner")>();
  return { ...real, requestApa: (input: Parameters<typeof real.requestApa>[0]) => { asked.calls += 1; return real.requestApa(input); } };
});
const { withApaFormatting } = await import("./apaExport");

type Node = Record<string, unknown>;
const mark = (id: string): Node => ({ type: "footnoteReference", attrs: { id } });
const text = (value: string): Node => ({ type: "text", text: value });
const para = (...content: Node[]): Node => ({ type: "paragraph", content });
const quote = (...content: Node[]): Node => ({ type: "blockquote", content: [para(...content)] });

const sources: ResearchData["sources"] = [
  { id: "ok", kind: "book", title: "Nurseries", authors: ["Ada Okafor"], publisher: "Example Press", year: "2019" },
  { id: "lee", kind: "book", title: "Lanterns", authors: ["Bo Lee"], publisher: "Example Press", year: "2020" },
];
const cite = (id: string, sourceId: string, extra: Partial<Footnote> = {}): Footnote => ({ id, text: "", sourceId, ...extra });
const footnotes: Footnote[] = [
  cite("c-said", "ok", { locator: "42" }),
  { id: "n-free", text: "A free remark." },
  cite("n-src", "lee", { text: "Also see this.", locator: "7" }),
  cite("c-nar", "ok", { narrative: true }),
  cite("c-a", "ok"),
  cite("c-b", "lee"),
  cite("c-quote", "ok", { locator: "9" }),
  cite("c-q", "ok"),
  cite("c-ask", "ok"),
  cite("c-start", "lee"),
];

function apaProject(): ExportProject {
  const project = createExportFixture();
  project.research = { sources, notes: [], footnotes, citationStyle: "apa" };
  project.entries[0].content = {
    type: "doc",
    content: [
      para(text("Nurseries are safe, she said."), mark("c-said")),
      para(text("A remark."), mark("n-free")),
      para(text("Another."), mark("n-src")),
      para(text("See "), mark("c-nar"), text(" for more.")),
      para(text("Both agree."), mark("c-a"), text(" "), mark("c-b")),
      quote(text("This is the end of the quote."), mark("c-quote")),
      para(text('He wrote "safe nurseries."'), mark("c-q")),
      para(text("Is it safe?"), mark("c-ask")),
      para(mark("c-start"), text(" opens a paragraph.")),
    ],
  };
  return project;
}

const flat = (block: Block) => block.runs.map((r) => r.text).join("");
const bodyBlocks = (blocks: Block[]) => blocks.filter((b) => b.kind === "paragraph").map(flat);

describe("APA export model", () => {
  let formatted: ExportProject;
  let result: ReturnType<typeof documentBlocks>;
  beforeAll(async () => {
    formatted = await withApaFormatting(apaProject());
    result = documentBlocks(formatted);
  });

  it("puts source-only marks in the sentence, before the full stop, with no superscript", () => {
    const lines = bodyBlocks(result.blocks);
    expect(lines).toContain("Nurseries are safe, she said (Okafor, 2019, p. 42).");
    const said = result.blocks.find((b) => flat(b).startsWith("Nurseries are safe"))!;
    expect(said.runs.some((r) => r.superscript || r.footnote !== undefined)).toBe(false);
    expect(said.runs.some((r) => r.apaCite)).toBe(true);
  });

  it("joins a cluster into one parenthetical and leaves no space over", () => {
    expect(bodyBlocks(result.blocks)).toContain("Both agree (Lee, 2020; Okafor, 2019).");
  });

  it("writes a narrative mark as Author (year)", () => {
    expect(bodyBlocks(result.blocks)).toContain("See Okafor (2019) for more.");
  });

  it("keeps the punctuation of a block quote where it is", () => {
    expect(bodyBlocks(result.blocks)).toContain("This is the end of the quote. (Okafor, 2019, p. 9)");
  });

  it("moves a full stop after a closing quotation mark, and leaves a question mark", () => {
    const lines = bodyBlocks(result.blocks);
    expect(lines).toContain('He wrote "safe nurseries" (Okafor, 2019).');
    expect(lines).toContain("Is it safe? (Okafor, 2019)");
    expect(lines).toContain("(Lee, 2020) opens a paragraph.");
  });

  it("numbers only the real notes and gives the text+source note its citation", () => {
    expect(result.notes.map((n) => [n.number, n.text])).toEqual([
      [1, "A free remark."],
      [2, "Also see this. (Lee, 2020, p. 7)"],
    ]);
  });

  it("lists the APA entries in APA order", () => {
    expect(result.bibliography.map((b) => b.id)).toEqual(["lee", "ok"]);
    expect(result.bibliography[0].text).toMatch(/^Lee, B\. \(2020\)\. /);
  });

  it("returns the keys it returns today", () => {
    expect(Object.keys(result).sort()).toEqual(Object.keys(documentBlocks(createExportFixture())).sort());
  });

  it("refuses an APA project that was not formatted", () => {
    expect(() => documentBlocks(apaProject())).toThrow(
      "APA citations were not formatted for this export. Try the export again.",
    );
  });

  it("gives an APA block quote the body line height and no blank lines around it", () => {
    const quoted = result.blocks.find((b) => flat(b).startsWith("This is the end"))!;
    expect(quoted.lineHeight).toBeUndefined();
    expect(quoted.spaceBefore).toBeUndefined();
    expect(quoted.spaceAfter).toBeUndefined();
    expect(quoted.indentLeft).toBe(36);
  });

  it("a Chicago project keeps its block quote look", () => {
    const chicago = apaProject();
    chicago.research = { ...chicago.research!, citationStyle: undefined };
    const quoted = documentBlocks(chicago).blocks.find((b) => flat(b).startsWith("This is the end"))!;
    expect(quoted.lineHeight).toBe(1);
    expect(quoted.spaceBefore).toBe(12);
  });
});

// RD-2: APA's rule for level 1 (centred, bold) is the one a section title follows in exports; it stays level 2.
describe("APA section titles (RD-2)", () => {
  const withSections = (pr: ExportProject) => {
    pr.entries[0].title = "Introduction";
    const method = entry("section", "Method");
    pr.entries.push(method);
    pr.order = [...pr.order, method.id];
    return pr;
  };
  const titleBlocks = (blocks: Block[]) =>
    blocks.filter((b) => b.kind === "heading" && ["Introduction", "Method"].includes(flat(b))).map((b) => [flat(b), b.level, b.align]);

  it("an APA project's section titles are centred and stay level 2; the project title has no alignment of its own", async () => {
    const pr = withSections(apaProject());
    const { blocks } = documentBlocks(await withApaFormatting(pr));
    expect(titleBlocks(blocks)).toEqual([["Introduction", 2, "center"], ["Method", 2, "center"]]);
    const projectTitle = blocks.find((b) => b.kind === "heading" && flat(b) === pr.title)!;
    expect(projectTitle.level).toBe(1);
    expect(projectTitle.align).toBeUndefined();
  });

  it("a Chicago project's section titles carry no alignment", () => {
    const chicago = withSections(apaProject());
    chicago.research = { ...chicago.research!, citationStyle: undefined };
    expect(titleBlocks(documentBlocks(chicago).blocks)).toEqual([["Introduction", 2, undefined], ["Method", 2, undefined]]);
  });
});

describe("APA marks the engine has no entry for", () => {
  it("leaves the sentence as written when the source is gone", async () => {
    const project = apaProject();
    project.research = { ...project.research!, footnotes: [...footnotes, cite("c-ghost", "gone")] };
    project.entries[0].content = { type: "doc", content: [para(text("Said once."), mark("c-ghost"))] };
    const out = documentBlocks(await withApaFormatting(project));
    expect(out.blocks.map(flat)).toContain("Said once.");
    expect(out.notes).toEqual([]);
  });
});

describe("withApaFormatting", () => {
  it("returns a Chicago project as it is and never asks the engine", async () => {
    const before = asked.calls;
    const chicago = createExportFixture();
    expect(await withApaFormatting(chicago)).toBe(chicago);
    const plain = newProject("Plain");
    expect(await withApaFormatting(plain)).toBe(plain);
    expect(asked.calls).toBe(before);
  });

  it("adds the formatted result to an APA project without changing the original", async () => {
    const project = apaProject();
    const before = JSON.stringify(project);
    const out = await withApaFormatting(project);
    expect(out).not.toBe(project);
    expect(out.apa?.references.length).toBeGreaterThan(0);
    expect(JSON.stringify(project)).toBe(before);
  });

  it("uses the project's own list scope", async () => {
    const project = apaProject();
    project.documentSettings = { ...defaultDocumentSettings, bibliography: true, bibliographyScope: "all" };
    const out = await withApaFormatting(project);
    expect(out.apa?.references.map((r) => r.id).sort()).toEqual(["lee", "ok"]);
  });
});
