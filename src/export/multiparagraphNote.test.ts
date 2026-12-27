import { expect, it } from "vitest";
import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { newProject } from "../model";
import { exportDocx } from "./docx";
import { exportPdf } from "./pdf";
import { note, para, text } from "./media-fixtures";
import { notesFixture } from "./wordFixtures";
import { wordParts } from "./wordParts";
import { drawnText, pageStreams } from "./pdfParts";

// Footnotes whose text has blank-line paragraph breaks.
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const THREE =
  "First paragraph of the note.\n\nSecond paragraph, after a blank line.\n\nThird paragraph stays last.";

function project(notes: Record<string, { text: string; sourceId?: string; locator?: string }>) {
  const p = newProject("Multi-paragraph notes");
  p.research = {
    sources: [
      { id: "s", kind: "book", title: "A Book", authors: ["Jane Smith"], publisher: "Press", year: "2026" },
    ],
    notes: [],
    footnotes: Object.entries(notes).map(([id, n]) => ({ id, ...n })),
  };
  p.entries[0].content = {
    type: "doc",
    content: [para(text("Body text"), ...Object.keys(notes).map(note))],
  };
  return p;
}

const noteXml = async (p: ReturnType<typeof project>) => (await wordParts(await exportDocx(p))).footnotes;
// The user-defined footnote element for number n (separator footnotes have ids -1 and 0).
const footnoteBody = (xml: string, id: number) =>
  xml.match(new RegExp(`<w:footnote w:id="${id}">([\\s\\S]*?)</w:footnote>`))![1];
const paragraphs = (xml: string) => xml.match(/<w:p>[\s\S]*?<\/w:p>|<w:p [\s\S]*?<\/w:p>/g) ?? [];

// Footnote-area text (size 10) regrouped into drawn lines: one entry per distinct baseline.
const noteDraws = (drawn: { text: string; x: number; y: number; size: number }[]) => {
  const lines: { text: string; x: number; y: number }[] = [];
  for (const d of drawn.filter((d) => d.size === 10 && d.text !== "1")) {
    const line = lines.find((l) => l.y === d.y);
    if (line) line.text += d.text;
    else lines.push({ text: d.text, x: d.x, y: d.y });
  }
  return lines;
};

it("DOCX writes one w:p per note paragraph, with the reference mark in the first only", async () => {
  const xml = footnoteBody(await noteXml(project({ n: { text: THREE } })), 1);
  const ps = paragraphs(xml);
  expect(ps).toHaveLength(3);
  expect(ps[0]).toContain("<w:footnoteRef/>");
  expect(ps[1]).not.toContain("footnoteRef");
  expect(ps[2]).not.toContain("footnoteRef");
  expect(ps[0]).toContain("First paragraph of the note.");
  expect(ps[1]).toContain("Second paragraph, after a blank line.");
  expect(ps[2]).toContain("Third paragraph stays last.");
  expect(xml).not.toMatch(/<w:t[^>]*>[^<]*[\r\n]/);
});

it("DOCX keeps a citation after a multi-paragraph note text in the last paragraph, italics intact", async () => {
  const xml = footnoteBody(
    await noteXml(project({ n: { text: "One.\n\nTwo.", sourceId: "s", locator: "4" } })),
    1,
  );
  const ps = paragraphs(xml);
  expect(ps).toHaveLength(2);
  expect(ps[0]).toContain("One.");
  expect(ps[1]).toContain("Two.");
  expect(ps[1]).toContain("A Book");
  expect(ps[1]).toContain("<w:i/>");
});

it("a note with only single newlines is one paragraph in DOCX and PDF, joined by spaces", async () => {
  const p = project({ n: { text: "Line one\nline two\r\nline three" } });
  const ps = paragraphs(footnoteBody(await noteXml(p), 1));
  expect(ps).toHaveLength(1);
  expect(ps[0]).toContain("Line one line two line three");
  const lines = noteDraws((await drawnText(p)).pieces);
  expect(lines.map((d) => d.text)).toEqual(["1. Line one line two line three"]);
});

it("PDF exports a three-paragraph note without the shaping refusal, in order, one block each", async () => {
  const { pieces, count } = await drawnText(project({ n: { text: THREE } }));
  expect(count).toBe(1);
  const lines = noteDraws(pieces);
  // Each paragraph is its own line, top to bottom; no newline is ever drawn.
  expect(lines.map((d) => d.text)).toEqual([
    "1. First paragraph of the note.",
    "Second paragraph, after a blank line.",
    "Third paragraph stays last.",
  ]);
  expect(lines[0].y).toBeGreaterThan(lines[1].y);
  expect(lines[1].y).toBeGreaterThan(lines[2].y);
  // Continuation paragraphs are indented 12pt past the first line's left edge.
  expect(lines[1].x - lines[0].x).toBe(12);
  expect(lines[2].x).toBe(lines[1].x);
  expect(pieces.some((d) => /[\r\n]/.test(d.text))).toBe(false);
});

it("PDF keeps the multi-paragraph note on the page it is cited on and counts its height", async () => {
  const p = project({ n: { text: THREE } });
  const bottom = Math.min(...noteDraws((await drawnText(p)).pieces).map((d) => d.y));
  expect(bottom).toBeGreaterThanOrEqual(72 - 1); // never below the bottom margin
});

it("PDF still refuses unsupported scripts and overlong notes, with the same messages", async () => {
  await expect(
    exportPdf(project({ n: { text: "Latin.\n\nالعربية" } })),
  ).rejects.toThrow("needs script shaping");
  await expect(
    exportPdf(project({ n: { text: ("A very long note sentence. ".repeat(300) + "\n\n").repeat(3) } })),
  ).rejects.toThrow(
    "A footnote is too long to fit on one PDF page. Export DOCX for flowing footnotes.",
  );
}, 20_000);

// Unchanged-output guard for notes without newlines
const unchangedProject = () => {
  const p = project({
    a: { text: "A short note." },
    b: { text: "", sourceId: "s", locator: "12" },
    c: { text: "A wrapped note. ".repeat(40), sourceId: "s", locator: "3" },
  });
  // This fixture carries no titles, so it isolates the note output.
  p.title = "";
  p.entries[0].title = "";
  return p;
};
const UNCHANGED = {
  docxFootnotes: "9ceb1cc2cccb1ad5dd7b810651d7b7338b853e2b7e67a97590c272929f30cc20",
  docxDocument: "56cccdc8703cac8f1ed36b4c9665bef3a07c93d89c790042e72f269dc4cf7487",
  pdfPages: 2,
  pdfContent: "1721a0f3affce6afea1e09903f337aa048055bae14852d61a9d85dd223089b0f",
};
it("leaves DOCX and PDF output for notes without newlines unchanged", async () => {
  const p = unchangedProject();
  const { footnotes, document } = await wordParts(await exportDocx(p));
  const got = { docxFootnotes: sha(footnotes), docxDocument: sha(document) };
  const pdf = await PDFDocument.load(await (await exportPdf(p)).arrayBuffer());
  expect({ ...got, pdfPages: pdf.getPageCount(), pdfContent: sha(pageStreams(pdf)) }).toEqual(UNCHANGED);
}, 20_000);

// Later paragraphs of a note get a first-line indent of 12 pt (240 twips), the measure the PDF uses.
it("DOCX indents the second and later note paragraphs by 240 twips, the first not at all (footnotes)", async () => {
  const { footnotes } = await wordParts(await exportDocx(notesFixture()));
  const ps = paragraphs(footnoteBody(footnotes, 1));
  expect(ps).toHaveLength(2);
  expect(ps[0]).not.toContain("<w:ind w:firstLine=");
  expect(ps[1]).toContain('<w:ind w:firstLine="240"');
});

it("a one-paragraph note has no indent", async () => {
  const xml = footnoteBody(await noteXml(project({ n: { text: "Only one paragraph." } })), 1);
  expect(xml).not.toContain("<w:ind");
});
