import { beforeAll, describe, expect, it, vi } from "vitest";
import { newProject } from "../../model";
import { defaultDocumentSettings, type ResearchData } from "../../research/types";
import type { ExportProject } from "../document";
import { exportDocx } from "../docx";
import { wordParts, type WordParts } from "../wordParts";

// The real APA engine runs here (no Worker in the unit tests: the runner loads it on the main thread).
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

// Repair of AP-19: one case forces the contents onto the path written without page numbers (the cached entries).
const layout = vi.hoisted(() => ({ fail: false }));
vi.mock("docx/layout", async (importOriginal) => {
  const real = await importOriginal<typeof import("docx/layout")>();
  return {
    ...real,
    layoutDocument: (...args: Parameters<typeof real.layoutDocument>) => {
      if (layout.fail) throw new Error("layout forced to fail");
      return real.layoutDocument(...args);
    },
  };
});

type Node = Record<string, unknown>;
const mark = (id: string): Node => ({ type: "footnoteReference", attrs: { id } });
const text = (value: string): Node => ({ type: "text", text: value });
const para = (...content: Node[]): Node => ({ type: "paragraph", content });
const heading = (level: number, value: string): Node => ({ type: "heading", attrs: { level }, content: [text(value)] });

const research = (citationStyle?: "apa"): ResearchData => ({
  sources: [
    { id: "ok", kind: "book", title: "Nurseries", authors: ["Ada Okafor"], publisher: "Example Press", year: "2019" },
    { id: "lee", kind: "book", title: "Lanterns", authors: ["Bo Lee"], publisher: "Example Press", year: "2020" },
  ],
  notes: [],
  footnotes: [
    { id: "c1", text: "", sourceId: "ok", locator: "42" },
    { id: "c2", text: "", sourceId: "lee" },
    { id: "c3", text: "", sourceId: "ok" },
    { id: "n1", text: "A real note." },
  ],
  ...(citationStyle ? { citationStyle } : {}),
});

function build(opts: { apa: boolean; templateId?: string; notes?: "foot" | "end"; withNote?: boolean }): ExportProject {
  const project = newProject("A paper");
  project.templateId = opts.templateId;
  project.research = research(opts.apa ? "apa" : undefined);
  project.documentSettings = { ...defaultDocumentSettings, bibliography: true, lineSpacing: 2, notes: opts.notes ?? "foot", pageNumbers: true };
  project.entries[0].title = "Opening";
  project.entries[0].content = {
    type: "doc",
    content: [
      heading(1, "Level one"),
      heading(2, "Level two"),
      heading(3, "Level three"),
      para(text("Nurseries are safe, she said."), mark("c1")),
      para(text("Both agree."), mark("c3"), text(" "), mark("c2")),
      ...(opts.withNote ? [para(text("A remark."), mark("n1"))] : []),
    ],
  };
  return project;
}

const paragraphs = (xml: string) => [...xml.matchAll(/<w:p>(?:(?!<\/w:p>)[\s\S])*<\/w:p>/g)].map((m) => m[0]);
const find = (xml: string, value: string) => paragraphs(xml).find((p) => p.includes(`>${value}</w:t>`));
const bold = (p: string) => /<w:b[ />]/.test(p) && !/<w:b w:val="(false|0)"/.test(p);

describe("APA Word file", () => {
  let apa: WordParts;
  beforeAll(async () => {
    apa = await wordParts(await exportDocx(build({ apa: true, notes: "end" })));
  });

  it("starts References on a new page, bold and centred", () => {
    const heading = find(apa.document, "References")!;
    expect(heading).toBeDefined();
    expect(heading).toContain("<w:pageBreakBefore/>");
    expect(heading).toContain('<w:jc w:val="center"/>');
    expect(bold(heading)).toBe(true);
    expect(find(apa.document, "Bibliography")).toBeUndefined();
  });

  it("hangs the entries 0.5 inch at the body's line spacing with no space after", () => {
    const entry = paragraphs(apa.document).find((p) => p.includes("Lanterns"))!;
    expect(entry).toContain('w:hanging="720"');
    expect(entry).toContain('w:line="480"');
    expect(entry).toContain('w:after="0"');
  });

  it("writes the in-text citation as a normal run", () => {
    const sentence = paragraphs(apa.document).find((p) => p.includes("she said"))!;
    expect(sentence.replace(/<[^>]+>/g, "")).toBe("Nurseries are safe, she said (Okafor, 2019, p. 42).");
    expect(sentence).not.toContain("vertAlign");
    expect(sentence).not.toContain("footnoteReference");
    expect(sentence).not.toContain("endnoteReference");
    const cluster = paragraphs(apa.document).find((p) => p.includes("Both agree"))!;
    expect(cluster.replace(/<[^>]+>/g, "")).toBe("Both agree (Lee, 2020; Okafor, 2019).");
  });

  it("has no Notes heading and no notes when the paper has only in-text citations", () => {
    expect(find(apa.document, "Notes")).toBeUndefined();
    expect(apa.endnotes.match(/<w:endnote [^>]*w:id="[1-9]/g) ?? []).toEqual([]);
  });

  it("gives the three heading levels their APA look", () => {
    const one = find(apa.document, "Level one")!;
    const two = find(apa.document, "Level two")!;
    const three = find(apa.document, "Level three")!;
    expect(one).toContain('<w:jc w:val="center"/>');
    expect(bold(one)).toBe(true);
    expect(two).toContain('<w:jc w:val="left"/>');
    expect(bold(two)).toBe(true);
    expect(/<w:i[ />]/.test(two)).toBe(false);
    expect(three).toContain('<w:jc w:val="left"/>');
    expect(bold(three)).toBe(true);
    expect(/<w:i[ />]/.test(three)).toBe(true);
    // Body size and no extra space around a heading: the line spacing is the body's.
    for (const p of [one, two, three]) {
      expect(p).toContain('w:line="480"');
      expect(p).toContain('w:before="0"');
      expect(p).toContain('w:after="0"');
    }
  });

  it("centres the section title and makes it bold, and keeps it a Heading 2 (RD-2)", () => {
    const section = find(apa.document, "Opening")!;
    expect(section).toContain('<w:jc w:val="center"/>');
    expect(bold(section)).toBe(true);
    expect(section).toContain('<w:pStyle w:val="Heading2"/>');
  });

  it("leaves the heading styles alone, so a Chicago project keeps its look", () => {
    expect(apa.styles).toContain('w:styleId="Heading1"');
  });

  it("a real note still shows in the Word notes part and is counted", async () => {
    const parts = await wordParts(await exportDocx(build({ apa: true, withNote: true })));
    expect(parts.footnotes).toContain("A real note.");
    expect(parts.footnotes).not.toContain("Okafor");
  });
});

describe("the contents written without page numbers", () => {
  it("lists References, not Bibliography, in an APA paper", async () => {
    const project = build({ apa: true });
    project.documentSettings = { ...project.documentSettings!, toc: true };
    layout.fail = true;
    try {
      const { document } = await wordParts(await exportDocx(project));
      const sdt = document.match(/<w:sdt>[\s\S]*?<\/w:sdt>/)?.[0] ?? "";
      const titles = (sdt.match(/<w:p>[\s\S]*?<\/w:p>/g) ?? [])
        .filter((p) => /<w:pStyle w:val="TOC\d"\/>/.test(p))
        .map((p) => p.match(/<w:t[^>]*>([^<]+)<\/w:t>/)?.[1] ?? "");
      expect(titles).toContain("References");
      expect(titles).not.toContain("Bibliography");
    } finally {
      layout.fail = false;
    }
  });
});

describe("page numbers", () => {
  it("a Chicago-template project with APA counts its first page as 1 and has no separate first page", async () => {
    const { document } = await wordParts(await exportDocx(build({ apa: true, templateId: "chicago" })));
    expect(document).toContain('<w:pgNumType w:start="1"/>');
    expect(/<w:titlePg(?! w:val="false")/.test(document)).toBe(false);
  });

  it("a Chicago project keeps its unnumbered title page", async () => {
    const { document } = await wordParts(await exportDocx(build({ apa: false, templateId: "chicago" })));
    expect(document).toContain('<w:pgNumType w:start="0"/>');
    expect(/<w:titlePg(?! w:val="false")/.test(document)).toBe(true);
  });
});

describe("a Chicago project", () => {
  it("keeps Bibliography and plain headings", async () => {
    const { document } = await wordParts(await exportDocx(build({ apa: false })));
    expect(find(document, "Bibliography")).toBeDefined();
    expect(find(document, "References")).toBeUndefined();
    const three = find(document, "Level three")!;
    expect(/<w:i[ />]/.test(three)).toBe(false);
    expect(find(document, "Level one")).toContain('<w:jc w:val="left"/>');
    expect(find(document, "Opening")).toContain('<w:jc w:val="left"/>');
  });
});
