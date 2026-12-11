import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Footnote, ResearchData } from "../research/types";
import type { ExportProject } from "./document";
import { createExportFixture } from "./export-fixtures";
import { projectMarkdown, projectPlainText } from "./textExport";

// The real engine runs here (no Worker in the unit tests: the runner loads it on the main thread).
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
const { withApaFormatting } = await import("./apaExport");

type Node = Record<string, unknown>;
const mark = (id: string): Node => ({ type: "footnoteReference", attrs: { id } });
const text = (value: string, marks?: Node[]): Node => ({ type: "text", text: value, ...(marks ? { marks } : {}) });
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
      para(text("Bold ending.", [{ type: "bold" }]), mark("c-said")),
    ],
  };
  return project;
}

describe("APA Markdown and plain text", () => {
  let formatted: ExportProject;
  beforeAll(async () => {
    formatted = await withApaFormatting(apaProject());
  });

  it("prints in-text citations in the sentence and numbers only real notes (Markdown)", () => {
    const md = projectMarkdown(formatted);
    expect(md).toContain("Nurseries are safe, she said (Okafor, 2019, p. 42).");
    expect(md).toContain("A remark.[^1]");
    expect(md).toContain("Another.[^2]");
    expect(md).toContain("See Okafor (2019) for more.");
    expect(md).toContain("Both agree (Lee, 2020; Okafor, 2019).");
    expect(md).toContain("> This is the end of the quote. (Okafor, 2019, p. 9)");
    expect(md).toContain("**Bold ending** (Okafor, 2019, p. 42)**.**");
    expect(md).toContain("[^1]: A free remark.");
    expect(md).toContain("[^2]: Also see this. (Lee, 2020, p. 7)");
    expect(md).not.toContain("[^3]");
    expect(md).toContain("## References");
    expect(md).not.toContain("Bibliography");
    expect(md).toMatch(/- Lee, B\. \(2020\)\. /);
  });

  it("prints the same in plain text", () => {
    const txt = projectPlainText(formatted);
    expect(txt).toContain("Nurseries are safe, she said (Okafor, 2019, p. 42).");
    expect(txt).toContain("A remark.[1]");
    expect(txt).toContain("Another.[2]");
    expect(txt).toContain("Both agree (Lee, 2020; Okafor, 2019).");
    expect(txt).toContain("2. Also see this. (Lee, 2020, p. 7)");
    expect(txt).not.toContain("[3]");
    expect(txt).toContain("References\n\n----------");
    expect(txt).not.toContain("Bibliography");
  });

  it("refuses an APA project that was not formatted", () => {
    const message = "APA citations were not formatted for this export. Try the export again.";
    expect(() => projectMarkdown(apaProject())).toThrow(message);
    expect(() => projectPlainText(apaProject())).toThrow(message);
  });
});

describe("Chicago Markdown and plain text", () => {
  it("keep the Bibliography heading and numbered notes", () => {
    const project = createExportFixture();
    expect(projectMarkdown(project)).toContain("## Bibliography");
    expect(projectPlainText(project)).toContain("Bibliography\n\n-----------");
  });
});
