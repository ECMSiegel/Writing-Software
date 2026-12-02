import { expect, it } from "vitest";
import JSZip from "jszip";
import { PDFArray, PDFDocument } from "pdf-lib";
import { decodePDFRawStream, type PDFRawStream } from "pdf-lib/cjs/core/index.js";
import { newProject } from "../model";
import { documentBlocks } from "./document";
import { exportDocx } from "./docx";
import { exportPdf } from "./pdf";

const WORDS = "alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega ".repeat(3).trim();

function project(align?: string, marks: { type: string; attrs?: Record<string, unknown> }[] = []) {
  const p = newProject("Format test");
  p.entries[0].content = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        attrs: align ? { textAlign: align } : {},
        content: [{ type: "text", text: WORDS, ...(marks.length ? { marks } : {}) }],
      },
    ],
  };
  return p;
}
const mark = { type: "textFormat", attrs: { color: "red", highlight: "yellow" } };

async function pdfStream(p: ReturnType<typeof project>) {
  const pdf = await PDFDocument.load(await (await exportPdf(p)).arrayBuffer());
  const contents = pdf.getPage(0).node.Contents();
  const streams = (
    contents instanceof PDFArray ? contents.asArray().map((r) => pdf.context.lookup(r)) : [contents]
  ) as PDFRawStream[];
  return streams.map((st) => new TextDecoder("latin1").decode(decodePDFRawStream(st).decode())).join("\n");
}
// Each text draw in the stream as {x, y}; one line of the page shares one y.
const draws = (stream: string) =>
  [...stream.matchAll(/1 0 0 1 ([\d.-]+) ([\d.-]+) Tm/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));

it("the shared document carries colour and highlight as print hex, and justify as the block's align", () => {
  const { blocks } = documentBlocks(project("justify", [mark]));
  const body = blocks.find((b) => b.runs.some((r) => r.text.startsWith("alpha")))!;
  expect(body.align).toBe("justify");
  expect(body.runs[0].color).toBe("#b3261e");
  expect(body.runs[0].highlight).toBe("#fff0a0");
  const plain = documentBlocks(project()).blocks.find((b) => b.runs.some((r) => r.text.startsWith("alpha")))!;
  expect(plain.runs[0].color).toBeUndefined();
  expect(plain.runs[0].highlight).toBeUndefined();
});

it("Word: run colour, shading and justified paragraphs", async () => {
  const zip = await JSZip.loadAsync(await (await exportDocx(project("justify", [mark]))).arrayBuffer());
  const xml = await zip.file("word/document.xml")!.async("text");
  expect(xml).toMatch(/<w:color w:val="B3261E"\/>/i);
  expect(xml).toMatch(/<w:shd [^>]*w:fill="FFF0A0"/i);
  expect(xml).toMatch(/<w:jc w:val="both"\/>/);
});

it("Word: an unmarked, unaligned paragraph has no colour, shading or both-justify", async () => {
  const zip = await JSZip.loadAsync(await (await exportDocx(project())).arrayBuffer());
  const xml = await zip.file("word/document.xml")!.async("text");
  expect(xml).not.toMatch(/w:fill="FFF0A0"/i);
  expect(xml).not.toMatch(/<w:jc w:val="both"\/>/);
});

it("PDF: a coloured run is drawn in its colour over a filled rectangle", async () => {
  const stream = await pdfStream(project(undefined, [mark]));
  expect(stream).toMatch(/0\.7[0-9]* 0\.1[0-9]* 0\.1[0-9]* rg/); // #b3261e
  expect(stream).toMatch(/1 0\.94[0-9]* 0\.62[0-9]* rg/); // #fff0a0
  expect(stream).toMatch(/1 0\.94[0-9]* 0\.62[0-9]* rg[\s\S]*?\nf\n/); // the rectangle is filled before the text
});

it("PDF: justify stretches the spaces so full lines reach the right margin; the last line stays left", async () => {
  const left = draws(await pdfStream(project("left")));
  const justified = draws(await pdfStream(project("justify")));
  const lineEnds = (d: { x: number; y: number }[]) => {
    const byLine = new Map<number, number[]>();
    for (const t of d) byLine.set(t.y, [...(byLine.get(t.y) ?? []), t.x]);
    // Skip the two heading lines (title, section) above the paragraph.
    return [...byLine.entries()].sort((a, b) => b[0] - a[0]).slice(2).map(([, xs]) => Math.max(...xs));
  };
  const l = lineEnds(left),
    j = lineEnds(justified);
  expect(j.length).toBe(l.length);
  expect(j.length).toBeGreaterThan(2);
  // The last word of a full line starts further right when the spaces are stretched.
  expect(j[0]).toBeGreaterThan(l[0] + 1);
  // The final line of the paragraph is unchanged.
  expect(j[j.length - 1]).toBeCloseTo(l[l.length - 1], 3);
});
