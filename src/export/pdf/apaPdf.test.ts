import { describe, expect, it, vi } from "vitest";
import { PDFPage } from "pdf-lib";
import { exportPdf } from "./index";
import { createExportFixture } from "../export-fixtures";
import type { ExportProject } from "../document";
import { defaultDocumentSettings, type ResearchData } from "../../research/types";

// The real APA engine runs here (no Worker in unit tests: the runner loads it on the main thread).
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

type Drawn = { page: number; text: string; x: number; y: number };

// Every piece of text drawn on the PDF, with its page (0 based) and place.
async function drawn(project: ExportProject): Promise<Drawn[]> {
  const pages: PDFPage[] = [];
  const out: Drawn[] = [];
  const real = PDFPage.prototype.drawText;
  const spy = vi.spyOn(PDFPage.prototype, "drawText").mockImplementation(function (this: PDFPage, value, options) {
    if (!pages.includes(this)) pages.push(this);
    out.push({ page: pages.indexOf(this), text: value, x: options?.x ?? 0, y: options?.y ?? 0 });
    return real.call(this, value, options);
  });
  try {
    await exportPdf(project);
  } finally {
    spy.mockRestore();
  }
  return out;
}
const pageText = (all: Drawn[], page: number) => all.filter((d) => d.page === page).map((d) => d.text).join("");

type Node = Record<string, unknown>;
const text = (value: string): Node => ({ type: "text", text: value });
const heading = (level: number, value: string): Node => ({ type: "heading", attrs: { level }, content: [text(value)] });
const para = (...content: Node[]): Node => ({ type: "paragraph", content });

const sources: ResearchData["sources"] = [
  { id: "ok", kind: "book", title: "Nurseries", authors: ["Ada Okafor"], publisher: "Example Press", year: "2019" },
  { id: "lee", kind: "book", title: "Lanterns", authors: ["Bo Lee"], publisher: "Example Press", year: "2020" },
];

function project(style: "apa" | "chicago", templateId?: string): ExportProject {
  const p = createExportFixture();
  p.templateId = templateId;
  p.research = {
    sources,
    notes: [],
    footnotes: [
      { id: "c1", text: "", sourceId: "ok", locator: "42" },
      { id: "c2", text: "", sourceId: "lee" },
    ],
    ...(style === "apa" ? { citationStyle: "apa" as const } : {}),
  };
  p.documentSettings = { ...defaultDocumentSettings, bibliography: true, fontSize: 12, lineSpacing: 2 };
  p.entries[0].content = {
    type: "doc",
    content: [
      heading(1, "Method"),
      heading(2, "Sample"),
      heading(3, "Detail"),
      para(text("Nurseries are safe, she said."), { type: "footnoteReference", attrs: { id: "c1" } }),
      para(text("Lanterns help."), { type: "footnoteReference", attrs: { id: "c2" } }),
    ],
  };
  return p;
}

describe("APA PDF export (today's exporter)", () => {
  it("names the list References, puts the citation in the sentence and numbers the first page 1", async () => {
    const all = await drawn(project("apa"));
    const joined = all.map((d) => d.text).join("");
    expect(joined).toContain("References");
    expect(joined).not.toContain("Bibliography");
    expect(pageText(all, 0)).toContain("(Okafor, 2019, p. 42).");
    expect(all.some((d) => d.page === 0 && d.text === "1")).toBe(true);
  });

  it("numbers an APA title page 1 too", async () => {
    const all = await drawn(project("apa", "apa"));
    expect(all.some((d) => d.page === 0 && d.text === "1")).toBe(true);
  });

  it("starts References on a new page, centred, entries at the body spacing with nothing between", async () => {
    const all = await drawn(project("apa"));
    const page = all.filter((d) => d.page === all.find((x) => x.text === "References")!.page);
    const title = page.find((d) => d.text === "References")!;
    expect(title.page).toBeGreaterThan(0);
    expect(title.x).toBeGreaterThan(200);
    const okafor = page.find((d) => d.text === "Okafor,")!;
    const lee = page.find((d) => d.text === "Lee,")!;
    expect(okafor).toBeTruthy();
    expect(lee).toBeTruthy();
    // 12 pt text at line spacing 2: one 24 pt step, no blank line.
    // (Lee sorts before Okafor.)
    expect(lee.y - okafor.y).toBeCloseTo(24, 5);
  });

  it("draws Heading 1 centred and Heading 2 on the left", async () => {
    const all = await drawn(project("apa"));
    const one = all.find((d) => d.text === "Method")!;
    const two = all.find((d) => d.text === "Sample")!;
    expect(one.x).toBeGreaterThan(200);
    expect(one.x).toBeLessThan(306);
    expect(two.x).toBeLessThan(100);
  });

  // RD-2: "Method" and "Sample" above are headings the writer typed; the section title is the fixture's "Opening".
  it("draws a section title centred, as Heading 1 (RD-2)", async () => {
    const all = await drawn(project("apa"));
    const title = all.find((d) => d.text === "Opening")!;
    expect(title.page).toBe(0);
    expect(title.x).toBeGreaterThan(200);
    expect(title.x).toBeLessThan(306);
  });

  it("leaves a Chicago project alone: Bibliography, headings on the left", async () => {
    const all = await drawn(project("chicago"));
    const joined = all.map((d) => d.text).join("");
    expect(joined).toContain("Bibliography");
    expect(joined).not.toContain("References");
    expect(all.find((d) => d.text === "Method")!.x).toBeLessThan(100);
    expect(all.find((d) => d.text === "Opening")!.x).toBeLessThan(100);
  });
});
