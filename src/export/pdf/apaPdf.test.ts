import { describe, expect, it, vi } from "vitest";
import { drawnText } from "../pdfParts";
import { apaSources as sources, createExportFixture } from "../export-fixtures";
import { para, text } from "../media-fixtures";
import { bundledFontDataUrls, decodeFontDataUrl } from "../fonts";
import type { ExportFontSource } from "../fontSource";
import type { ExportProject } from "../document";
import { defaultDocumentSettings } from "../../research/types";

// The real APA engine runs here (no Worker in unit tests: the runner loads it on the main thread).
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

type Drawn = { page: number; text: string; x: number; y: number; face: string };

// Every piece of text drawn on the PDF, with its page (0 based) and place.
async function drawn(project: ExportProject, fonts?: ExportFontSource): Promise<Drawn[]> {
  return (await drawnText(project, undefined, undefined, fonts)).pieces;
}
const pageText = (all: Drawn[], page: number) => all.filter((d) => d.page === page).map((d) => d.text).join("");

const heading = (level: number, value: string) => ({ type: "heading", attrs: { level }, content: [text(value)] });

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

  it("takes a heading's bold from its runs, and prints no section name", async () => {
    const all = await drawn(project("apa"));
    for (const word of ["Method", "Sample", "Detail"]) expect(all.find((d) => d.text === word)!.face, word).toMatch(/Bold/);
    expect(all.find((d) => d.text === "Detail")!.face).toMatch(/BoldItalic/);
    expect(all.some((d) => d.text === "Opening")).toBe(false);
  });

  it("draws a level 3 heading in the chosen font too, in bold italic, though nothing else asks for that face", async () => {
    const p = project("apa");
    p.documentSettings = { ...p.documentSettings!, font: "MyFont" };
    // Arimo, the bundled sans, stands in for the chosen font.
    const fonts: ExportFontSource = {
      resolve: async (family, bold, italic) => {
        const style = bold ? (italic ? "boldItalic" : "bold") : italic ? "italic" : "regular";
        return { bytes: decodeFontDataUrl(bundledFontDataUrls[`sans:${style}:latin`]!), family, exact: true, embedding: "installable" };
      },
    };
    const all = await drawn(p, fonts);
    expect(all.find((d) => d.text === "Method")!.face).toBe("Arimo-Bold");
    expect(all.find((d) => d.text === "Detail")!.face).toBe("Arimo-BoldItalic");
  });

  it("leaves a Chicago project alone: Bibliography, headings on the left", async () => {
    const all = await drawn(project("chicago"));
    const joined = all.map((d) => d.text).join("");
    expect(joined).toContain("Bibliography");
    expect(joined).not.toContain("References");
    expect(all.find((d) => d.text === "Method")!.x).toBeLessThan(100);
  });
});
