import { beforeAll, describe, expect, it, vi } from "vitest";
import { defaultDocumentSettings, type Footnote } from "../research/types";
import type { ExportProject, Block } from "./document";
import { documentBlocks } from "./document";
import { withApaFormatting } from "./apaExport";
import { apaNotes, apaSources as sources, cite, createExportFixture, quote } from "./export-fixtures";
import { note as mark, para, text } from "./media-fixtures";

// The real engine runs here (no Worker in the unit tests: the runner loads it on the main thread).
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const footnotes: Footnote[] = [...apaNotes, cite("c-q", "ok"), cite("c-ask", "ok"), cite("c-start", "lee")];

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
});

describe("names in an APA project", () => {
  it("prints no section names, and the project's name only for a titled template, with no alignment of its own", async () => {
    const pr = apaProject();
    pr.entries[0].title = "Introduction";
    const headings = async (templateId?: string) =>
      documentBlocks(await withApaFormatting({ ...pr, templateId })).blocks.filter((b) => b.kind === "heading");
    expect(await headings()).toEqual([]);
    expect(await headings("essay")).toEqual([{ kind: "heading", level: 1, listed: false, runs: [{ text: pr.title, bold: true }] }]);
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
    project.research = { ...project.research!, sources: [...sources, { id: "zed", kind: "book", title: "Orchards", authors: ["Cy Zed"], publisher: "Example Press", year: "2018" }] };
    const out = await withApaFormatting(project);
    expect(out.apa?.references.map((r) => r.id).sort()).toEqual(["lee", "ok", "zed"]);
  });
});
