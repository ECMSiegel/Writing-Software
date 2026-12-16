import { it, expect, vi } from "vitest";
import { newProject } from "../model";
import { documentBlocks } from "./document";
import { createEndnoteBlocks, createFootnotes } from "./document/notes";
import { exportDocx } from "./docx";
import { exportPdf } from "./pdf";
import { PDFArray, PDFDocument, PDFName, PDFPage } from "pdf-lib";
import JSZip from "jszip";
import { createHash } from "node:crypto";
import { createPendingPageCopy } from "../assets/assets";
import { createExportFixture } from "./export-fixtures";
import { projectMarkdown, projectPlainText } from "./textExport";
import {
  JPG_ID,
  PNG_ID,
  cell,
  image,
  imageAssets,
  note,
  para,
  table,
  text,
} from "./media-fixtures";
import {
  decodePDFRawStream,
  PDFRawStream,
} from "pdf-lib/cjs/core/index.js";
function fixture() {
  const project = newProject("Export fixture");
  project.research = {
    sources: [
      {
        id: "s",
        kind: "book",
        title: "A Book",
        authors: ["Jane Smith"],
        publisher: "Press",
        year: "2026",
      },
      { id: "unused", kind: "book", title: "Unused", authors: [] },
    ],
    notes: [],
    footnotes: [
      { id: "n", text: "A supporting note.", sourceId: "s", locator: "4" },
    ],
  };
  project.entries[0].content = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Writing with a note." },
          { type: "footnoteReference", attrs: { id: "n" } },
        ],
      },
      { type: "pageBreak" },
      {
        type: "paragraph",
        content: [{ type: "text", text: "A second page." }],
      },
    ],
  };
  return project;
}
it("numbers references by encounter and includes only cited sources", () => {
  const d = documentBlocks(fixture());
  expect(d.notes[0].number).toBe(1);
  expect(d.notes[0].text).toContain("Jane Smith");
  // blocks 0 and 1 are the project and section title headings, 2 the paragraph.
  expect(d.blocks[3].kind).toBe("pageBreak");
  expect(d.bibliography.map((x) => x.id)).toEqual(["s"]);
});
it("exports the ruler's document margin to Word and excludes the screen-only top gap", async () => {
  const p = fixture();
  p.documentSettings = {
    ...(p.documentSettings ?? {}),
    marginInches: 1.25,
  } as typeof p.documentSettings;
  p.pageLayout = {
    mode: "continuous",
    paper: "letter",
    margin: 120,
    zoom: 100,
    topGap: 128,
  };
  const documentXml = async (project: typeof p) => {
    const zip = await JSZip.loadAsync(await (await exportDocx(project)).arrayBuffer());
    return zip.file("word/document.xml")!.async("text");
  };
  const xml = await documentXml(p);
  const margins = xml.match(/<w:pgMar\b[^>]*\/>/)?.[0];
  expect(margins).toMatch(/w:top="1800"/);
  expect(margins).toMatch(/w:right="1800"/);
  expect(margins).toMatch(/w:bottom="1800"/);
  expect(margins).toMatch(/w:left="1800"/);
  // The gap is screen-only: any other gap exports the identical document.
  for (const topGap of [0, 200]) {
    const other = { ...p, pageLayout: { ...p.pageLayout!, topGap } };
    expect(await documentXml(other)).toBe(xml);
  }
});
it("uses automatic short notes in export notes", () => {
  const p = fixture();
  p.research!.autoShortNotes = true;
  p.research!.sources[0].title = "Lamps and Ledgers: Keeping the Coastal Lights";
  p.research!.sources[0].authors = ["Marguerite Halloway"];
  p.entries[0].content.content![0] = {
    type: "paragraph",
    content: [
      { type: "footnoteReference", attrs: { id: "n" } },
      { type: "footnoteReference", attrs: { id: "n2" } },
    ],
  };
  p.research!.footnotes.push({ id: "n2", text: "", sourceId: "s", locator: "8" });
  const notes = documentBlocks(p).notes;
  expect(notes[1].text).toMatch(/^Halloway, Lamps and Ledgers/);
  expect(notes[1].text).not.toContain("Press, 2026");
});
it("uses the shared Ibid. context for DOCX/PDF notes only after opt-in", () => {
  const p = fixture();
  p.entries[0].content.content![0] = {
    type: "paragraph",
    content: ["n", "n2", "n3"].map((id) => ({ type: "footnoteReference", attrs: { id } })),
  };
  p.research!.footnotes = ["8", "8", "9"].map((locator, i) => ({ id: ["n", "n2", "n3"][i], text: "", sourceId: "s", locator }));
  p.research!.autoShortNotes = true;
  expect(documentBlocks(p).notes.map((n) => n.text).join("|")).not.toContain("Ibid.");
  p.research!.citationPolicy = { scope: "manuscript", repeats: "ibid" };
  const notes = documentBlocks(p).notes;
  expect(notes.map((n) => n.text).slice(1)).toEqual(["Ibid.", "Ibid., 9."]);
  expect(notes[1].parts).toEqual([{ text: "Ibid.", italic: undefined }]);
});
it("restarts full DOCX/PDF citations per section only under section scope", () => {
  const p = fixture();
  p.research!.footnotes = [{ id: "n", text: "", sourceId: "s", locator: "4" }, { id: "n2", text: "", sourceId: "s", locator: "8" }];
  const second = { ...p.entries[0], id: "second", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "footnoteReference", attrs: { id: "n2" } }] }] } };
  p.entries.push(second);
  p.order.push("second");
  p.research!.citationPolicy = { scope: "manuscript", repeats: "short" };
  expect(documentBlocks(p).notes[1].text).toBe("Smith, A Book, 8.");
  p.research!.citationPolicy = { scope: "section", repeats: "ibid" };
  const notes = documentBlocks(p).notes;
  expect(notes.map((n) => n.number)).toEqual([1, 2]);
  expect(notes[1].text).toBe("Jane Smith, A Book (Press, 2026), 8.");
  expect(notes[1].parts.some((part) => part.italic && part.text === "A Book")).toBe(true);
});
it("uses project note settings for section-local endnote markers in the public document model", () => {
  const p = fixture();
  p.research!.footnotes.push({ id: "n2", text: "A second note." });
  const second = {
    ...p.entries[0],
    id: "second",
    title: "Second section",
    content: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "footnoteReference", attrs: { id: "n2" } }] }],
    },
  };
  p.entries.push(second);
  p.order.push("second");
  p.entries[0].title = "First section";
  p.documentSettings = {
    ...p.documentSettings,
    notes: "end",
    noteNumbering: "per-section",
  };

  const d = documentBlocks(p);
  expect(d.notes.map((n) => n.number)).toEqual([1, 1]);
  expect(d.blocks.flatMap((block) => block.runs).filter((run) => run.endnote).map((run) => run.endnote)).toEqual([1, 2]);
});
it("builds per-section endnote blocks under Notes", () => {
  const p = fixture();
  p.research!.footnotes.push({
    id: "n2",
    text: "A second note.",
  });
  const context = {
    n: { number: 1, form: "full" as const, locator: "4", sectionId: "first" },
    n2: { number: 2, form: "full" as const, locator: "", sectionId: "second" },
  };
  const { notes, reference } = createFootnotes(p.research!, context, {
    notes: "end",
    noteNumbering: "per-section",
  });
  reference({ type: "footnoteReference", attrs: { id: "n" } });
  reference({ type: "footnoteReference", attrs: { id: "n2" } });
  const blocks = createEndnoteBlocks(notes, {
    first: "First section",
    second: "Second section",
  }, "per-section");
  expect(blocks[0]).toMatchObject({ kind: "pageBreak" });
  expect(blocks[1].runs.map((run) => run.text).join("")).toBe("Notes");
  expect(blocks.filter((block) => block.kind === "heading").map((block) => block.runs.map((run) => run.text).join(""))).toEqual([
    "Notes",
    "First section",
    "Second section",
  ]);
  expect(blocks.filter((block) => block.kind === "paragraph").map((block) => block.runs.map((run) => run.text).join(""))).toEqual([
    "1. A supporting note. Jane Smith, A Book (Press, 2026), 4.",
    "1. A second note.",
  ]);
});
it("numbers note references separately in each section", () => {
  const p = fixture();
  p.research!.footnotes.push({ id: "n2", text: "A second note." });
  const context = {
    n: { number: 1, form: "full" as const, locator: "", sectionId: "first" },
    n2: { number: 2, form: "full" as const, locator: "", sectionId: "second" },
  };
  const { notes, reference } = createFootnotes(p.research!, context, {
    noteNumbering: "per-section",
    notes: "end",
  });
  reference({ type: "footnoteReference", attrs: { id: "n" } });
  const secondReference = reference({
    type: "footnoteReference",
    attrs: { id: "n2" },
  });
  expect(notes.map((note) => note.number)).toEqual([1, 1]);
  expect(notes.map((note) => note.referenceId)).toEqual([1, 2]);
  expect(secondReference).toEqual([{ text: "1", superscript: true, endnote: 2 }]);
});
it("refuses dangling footnote references", () => {
  const p = fixture();
  p.research!.footnotes = [];
  expect(() => documentBlocks(p)).toThrow("matching note");
});
it("retains strike and nested list semantics in the shared document", () => {
  const p = fixture();
  p.entries[0].content = {
    type: "doc",
    content: [
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [
                  { type: "text", text: "outer", marks: [{ type: "strike" }] },
                ],
              },
              {
                type: "orderedList",
                attrs: { start: 4 },
                content: [
                  {
                    type: "listItem",
                    content: [
                      {
                        type: "paragraph",
                        content: [{ type: "text", text: "inner" }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
  // The project and section title headings (T054) are not part of this list check.
  const blocks = documentBlocks(p).blocks.filter((b) => b.kind !== "heading");
  expect(
    blocks.map((b) => ({
      kind: b.list?.kind,
      level: b.list?.level,
      number: b.list?.number,
    })),
  ).toEqual([
    { kind: "bullet", level: 0, number: undefined },
    { kind: "ordered", level: 1, number: 4 },
  ]);
  expect(blocks[0].runs[0].strike).toBe(true);
});
it("creates an actual DOCX ZIP with native footnotes", async () => {
  const blob = await exportDocx(fixture());
  expect(blob.type).toContain("wordprocessingml");
  expect(
    Array.from(new Uint8Array(await blob.arrayBuffer()).slice(0, 2)),
  ).toEqual([80, 75]);
});
it("creates PDF pages with explicit page breaks and bibliography", async () => {
  const blob = await exportPdf(fixture());
  const pdf = await PDFDocument.load(await blob.arrayBuffer());
  expect(pdf.getPageCount()).toBe(3);
});

it("embeds bundled fonts for Latin extended, Greek, and Cyrillic PDF text", async () => {
  const p = fixture();
  p.entries[0].content = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Café — Ελληνικά — Кириллица" }],
      },
    ],
  };
  const bytes = new Uint8Array(await (await exportPdf(p)).arrayBuffer());
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBe(1);
});

it("embeds PDF-compatible font programs for multilingual text", async () => {
  const p = fixture();
  p.entries[0].content = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Café — Ελληνικά — Кириллица" }],
      },
    ],
  };
  const pdf = await PDFDocument.load(
    await (await exportPdf(p)).arrayBuffer(),
  );
  const fontPrograms = pdf.context
    .enumerateIndirectObjects()
    .map(([, object]) => object)
    .filter((object): object is PDFRawStream => object instanceof PDFRawStream)
    .map((stream) => decodePDFRawStream(stream).decode().slice(0, 4))
    .map((program) => String.fromCharCode(...program))
    .filter((signature) =>
      ["wOF2", "wOFF", "OTTO", "true", "\u0000\u0001\u0000\u0000"].includes(
        signature,
      ),
    );
  expect(fontPrograms.length).toBeGreaterThanOrEqual(3);
  expect(
    fontPrograms.every((signature) =>
      ["\u0000\u0001\u0000\u0000", "OTTO", "true"].includes(signature),
    ),
  ).toBe(true);
}, 20_000);

it("rejects scripts that need shaping instead of exporting corrupted PDF text", async () => {
  const p = fixture();
  p.entries[0].content = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "العربية" }] },
    ],
  };
  await expect(exportPdf(p)).rejects.toThrow("needs script shaping");
  await expect(exportPdf(p)).rejects.toThrow("choose Typst under PDF engine in the Export menu");
});

it("refuses a footnote too long for one legacy PDF page instead of truncating it, while DOCX still exports", async () => {
  const p = fixture();
  p.research!.footnotes = [
    { id: "long", text: "A very long note sentence. ".repeat(600) },
  ];
  p.entries[0].content = {
    type: "doc",
    content: [para(text("Body"), note("long"))],
  };
  await expect(exportPdf(p)).rejects.toThrow(
    "A footnote is too long to fit on one PDF page. Export DOCX for flowing footnotes.",
  );
  const docx = await exportDocx(p);
  expect(docx.size).toBeGreaterThan(1000);
}, 20_000);

it("writes footnotes, strike, nested numbering, and hard breaks as native DOCX XML", async () => {
  const p = fixture();
  p.entries[0].content = {
    type: "doc",
    content: [
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [
                  { type: "text", text: "struck", marks: [{ type: "strike" }] },
                  { type: "hardBreak" },
                  { type: "text", text: "after break" },
                  { type: "footnoteReference", attrs: { id: "n" } },
                ],
              },
              {
                type: "orderedList",
                attrs: { start: 4 },
                content: [
                  {
                    type: "listItem",
                    content: [
                      {
                        type: "paragraph",
                        content: [{ type: "text", text: "nested" }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
  const zip = await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer());
  const main = await zip.file("word/document.xml")!.async("string");
  const notes = await zip.file("word/footnotes.xml")!.async("string");
  const numbering = await zip.file("word/numbering.xml")!.async("string");
  expect(main).toContain("<w:strike");
  expect(main).toContain("<w:br");
  expect(main).toContain("<w:footnoteReference");
  expect(main.match(/<w:numPr>/g)?.length).toBe(2);
  expect(notes).toContain("A supporting note.");
  expect(numbering).toContain('<w:start w:val="4"/>');
});

it("writes native endnotes with decimal numbers in a two-section DOCX when numbering continues", async () => {
  const p = fixture();
  p.research!.footnotes.push({ id: "n2", text: "A second section note." });
  const second = {
    ...p.entries[0],
    id: "second",
    title: "Second section",
    content: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "footnoteReference", attrs: { id: "n2" } }] }],
    },
  };
  p.entries[0].title = "First section";
  p.entries.push(second);
  p.order.push("second");
  p.documentSettings = { ...p.documentSettings, notes: "end", noteNumbering: "continuous" };

  const zip = await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer());
  const document = await zip.file("word/document.xml")!.async("text");
  const endnotes = await zip.file("word/endnotes.xml")!.async("text");
  expect(document.match(/<w:endnoteReference\b/g)).toHaveLength(2);
  expect(document).not.toContain("<w:footnoteReference");
  expect(document).toContain('<w:numFmt w:val="decimal"/>');
  expect(document).toContain(">Notes</w:t>");
  expect(endnotes).toContain("A supporting note.");
  expect(endnotes).toContain("A second section note.");
});

it("places PDF endnotes after a two-section body and groups them under section titles", async () => {
  const p = fixture();
  p.research!.footnotes.push({ id: "n2", text: "A second section note." });
  p.entries[0].title = "First section";
  p.entries[0].content = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "First section body." }, { type: "footnoteReference", attrs: { id: "n" } }] },
    ],
  };
  p.entries.push({
    ...p.entries[0],
    id: "second",
    title: "Second section",
    content: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Second section body." }, { type: "footnoteReference", attrs: { id: "n2" } }] },
      ],
    },
  });
  p.order.push("second");
  p.documentSettings = {
    ...p.documentSettings,
    notes: "end",
    noteNumbering: "per-section",
  };
  const drawn: { text: string; page: number }[] = [];
  const real = PDFPage.prototype.drawText;
  vi.spyOn(PDFPage.prototype, "drawText").mockImplementation(function (this: PDFPage, value, options) {
    drawn.push({ text: value, page: this.doc.getPages().indexOf(this) });
    return real.call(this, value, options);
  });
  try {
    await exportPdf(p);
  } finally {
    vi.restoreAllMocks();
  }
  const all = drawn.map((item) => item.text).join("");
  expect(all.indexOf("Second section body.")).toBeLessThan(all.indexOf("Notes"));
  expect(all).toContain("First section");
  expect(all).toContain("Second section");
  expect(all).toContain("A supporting note.");
  expect(all).toContain("A second section note.");
}, 30_000);

it("preserves ordered-list restart values in DOCX numbering", async () => {
  const p = fixture();
  p.entries[0].content = {
    type: "doc",
    content: [
      {
        type: "orderedList",
        attrs: { start: 7 },
        content: [
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "seventh" }],
              },
            ],
          },
        ],
      },
    ],
  };
  const zip = await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer());
  const numbering = await zip.file("word/numbering.xml")!.async("string");
  expect(numbering).toContain('<w:start w:val="7"/>');
});

it("keeps every item of one ordered list in a single DOCX numbering instance", async () => {
  const p = fixture();
  p.entries[0].content = {
    type: "doc",
    content: [
      {
        type: "orderedList",
        attrs: { start: 7 },
        content: ["seventh", "eighth", "ninth"].map((text) => ({
          type: "listItem",
          content: [
            { type: "paragraph", content: [{ type: "text", text }] },
          ],
        })),
      },
    ],
  };
  const zip = await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer());
  const main = await zip.file("word/document.xml")!.async("string");
  const numbering = await zip.file("word/numbering.xml")!.async("string");
  // One shared instance is what makes Word continue 7, 8, 9 instead of
  // restarting the same start value on every paragraph.
  const numIds = [...main.matchAll(/<w:numId w:val="(\d+)"\/>/g)].map(
    (match) => match[1],
  );
  expect(numIds).toHaveLength(3);
  expect(new Set(numIds).size).toBe(1);
  expect(numbering.match(/<w:start w:val="7"\/>/g)?.length).toBe(1);
});

it("exports only http, https, and mailto links as DOCX hyperlinks", async () => {
  const p = fixture();
  const linked = (text: string, href: string) => ({
    type: "text",
    text,
    marks: [{ type: "link", attrs: { href } }],
  });
  p.entries[0].content = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          linked("web ", "https://example.com/a"),
          linked("mail ", "mailto:writer@example.com"),
          linked("script ", "javascript:alert(1)"),
          linked("local", "file:///etc/passwd"),
        ],
      },
    ],
  };
  const zip = await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer());
  const rels = await zip.file("word/_rels/document.xml.rels")!.async("string");
  const main = await zip.file("word/document.xml")!.async("string");
  expect(rels).toContain('Target="https://example.com/a"');
  expect(rels).toContain('Target="mailto:writer@example.com"');
  expect(rels).not.toContain("javascript:");
  expect(rels).not.toContain("file:");
  // Unsafe links keep their words as plain text.
  expect(main).toContain("script ");
  expect(main).toContain("local");
});

// --- images and tables ---------------------------------------------------
function mediaProject() {
  const p = fixture();
  p.research!.footnotes = [
    { id: "a", text: "Note A." },
    { id: "b", text: "Note B." },
    { id: "c", text: "Note C." },
  ];
  p.entries[0].content = {
    type: "doc",
    content: [
      para(text("Body one"), note("a")),
      image(PNG_ID),
      table(
        [cell("tableHeader", para(text("Head 1"))), cell("tableHeader", para(text("Head 2")))],
        [
          cell("tableCell", para(text("Cell"), note("b")), para(text("Second paragraph"))),
          cell("tableCell", para(text("Other"), note("c"))),
        ],
      ),
      image(JPG_ID, { width: 40, height: 20 }),
      para(text("Tail"), note("a")),
    ],
  };
  return p;
}
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const baseline = {
  blocks: "302960c29afbcf6f0012fedc8f4309014ac8b5764d3162600d39cd86bcbfaae5",
  doc: "05f14a59e4b9d444edd12caee95619d8cf4c32df66fcdd853d3f90cd3df1897b",
  fn: "921aab319d0fa36419743516cc40e15304b1600f7f216158780d49c6057aeb9d",
  md: "699c47590e5c74b38d98c99367c9f5e06fc848ba351b23cc72a5373e5f78c03b",
  txt: "bf7ec93d321aba309346be3e75d3d7f0cc87e45a3481a35dfaf069ed1b0b2bd0",
};
it("keeps documents without images or tables byte-identical to the pre-image exporters", async () => {
  const p = createExportFixture();
  // T054: Word and PDF now print titles; the pre-image blocks/DOCX hashes were taken without any,
  // so they are checked on the same project with its titles blanked. Markdown/text print titles as before.
  const untitled = { ...p, title: "", entries: p.entries.map((e) => ({ ...e, title: "" })) };
  const zip = await JSZip.loadAsync(await (await exportDocx(untitled)).arrayBuffer());
  expect(sha(JSON.stringify(documentBlocks(untitled)))).toBe(baseline.blocks);
  expect(sha(await zip.file("word/document.xml")!.async("string"))).toBe(baseline.doc);
  expect(sha(await zip.file("word/footnotes.xml")!.async("string"))).toBe(baseline.fn);
  expect(sha(projectMarkdown(p))).toBe(baseline.md);
  expect(sha(projectPlainText(p))).toBe(baseline.txt);
});
it("sizes images for four different export margins (left 2 in, others 1 in)", () => {
  const p = mediaProject();
  p.documentSettings = { ...p.documentSettings, marginInches: 1, margins: { top: 1, right: 1, bottom: 1, left: 2 } } as typeof p.documentSettings;
  const big = documentBlocks(p, imageAssets()).blocks.filter((b) => b.kind !== "heading")[1];
  // Letter is 612 pt wide: 3 in of side margins leave 396 pt, not the 468 pt of one-inch margins.
  expect(big.image!.width).toBeLessThanOrEqual(396 + 0.001);
  expect(big.image!.height).toBeLessThanOrEqual(792 - 144 + 0.001);
});

it("fits images to the text width keeping aspect ratio and numbers table notes in document order", () => {
  const d = documentBlocks(mediaProject(), imageAssets());
  const [, big, tbl, small] = d.blocks.filter((b) => b.kind !== "heading");
  expect(big.kind).toBe("image");
  // Letter, default margins: 2000x1000 px would be 1500x750 pt; it must shrink.
  expect(big.image!.width).toBeLessThanOrEqual(612 - d.settings.marginInches * 144 + 0.001);
  expect(big.image!.width / big.image!.height).toBeCloseTo(2, 5);
  expect(big.image!.mime).toBe("image/png");
  expect(big.image!.alt).toBe("A red pixel");
  expect(small.image).toMatchObject({ mime: "image/jpeg", width: 30, height: 15 });
  expect(tbl.table!.columns).toBe(2);
  expect(tbl.table!.rows[0].every((c) => c.header)).toBe(true);
  expect(tbl.table!.rows[1][0].blocks.map((b) => b.kind)).toEqual(["paragraph", "paragraph"]);
  expect(d.notes.map((n) => [n.number, n.text])).toEqual([
    [1, "Note A."],
    [2, "Note B."],
    [3, "Note C."],
  ]);
  expect(tbl.table!.rows[1][0].blocks[0].runs.at(-1)!.footnote).toBe(2);
});
it("refuses to export when an image's bytes are missing", async () => {
  const p = mediaProject();
  expect(() => documentBlocks(p)).toThrow("An image is missing");
  await expect(exportDocx(p)).rejects.toThrow("An image is missing");
  await expect(exportPdf(p)).rejects.toThrow("An image is missing");
}, 30_000);
it("refuses to export saved HTML as an image", async () => {
  const pageCopy = await createPendingPageCopy("<main>Saved page</main>");
  const p = mediaProject();
  p.entries[0].content = {
    type: "doc",
    content: [{ type: "image", attrs: { assetId: pageCopy.id } }],
  };
  expect(() => documentBlocks(p, new Map([[pageCopy.id, pageCopy]]))).toThrow(
    "A saved source page cannot be exported as an image.",
  );
});
it("writes real Word images, a header-repeating table, and footnotes inside cells", async () => {
  const zip = await JSZip.loadAsync(
    await (await exportDocx(mediaProject(), imageAssets())).arrayBuffer(),
  );
  const xml = await zip.file("word/document.xml")!.async("string");
  expect(xml.match(/<w:drawing>/g)).toHaveLength(2);
  expect(xml).toContain("<w:tbl>");
  expect(xml).toContain("<w:tblHeader");
  expect(xml.match(/<w:footnoteReference /g)).toHaveLength(4);
  expect(xml).toContain('descr="A red pixel"');
  const media = Object.keys(zip.files).filter((n) => n.startsWith("word/media/"));
  expect(media.some((n) => n.endsWith(".png"))).toBe(true);
  expect(media.some((n) => n.endsWith(".jpg") || n.endsWith(".jpeg"))).toBe(true);
  // The 2000x1000 px PNG is shrunk to the 6.5 in text width (624 px, ratio 2:1).
  expect(xml).toMatch(/<wp:extent cx="5943600" cy="2971800"/);
  const notesXml = await zip.file("word/footnotes.xml")!.async("string");
  expect(notesXml).toContain("Note B.");
});
it("draws PDF images and a table grid, paging between rows", async () => {
  const p = mediaProject();
  const bytes = await (await exportPdf(p, undefined, imageAssets())).arrayBuffer();
  const pdf = await PDFDocument.load(bytes);
  const objects = pdf.context.enumerateIndirectObjects().map(([, o]) => o);
  const images = objects.filter(
    (o): o is PDFRawStream =>
      o instanceof PDFRawStream && o.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"),
  );
  expect(images).toHaveLength(2);
  const content = pdf
    .getPages()
    .map((page) => {
      const contents = page.node.Contents();
      const streams = contents instanceof PDFArray ? contents.asArray().map((r) => pdf.context.lookup(r)) : [contents];
      return streams
        .map((st) => Buffer.from(decodePDFRawStream(st as PDFRawStream).decode()).toString("latin1"))
        .join("\n");
    })
    .join("\n");
  // 2 cells x 2 rows of table borders.
  expect(content.match(/^h\nS$/gm)).toHaveLength(4);
  expect(pdf.getPageCount()).toBe(1);
  // Many rows must flow onto more pages, never splitting a row.
  const many = mediaProject();
  many.entries[0].content = {
    type: "doc",
    content: [
      table(
        ...Array.from({ length: 60 }, (_, i) => [
          cell("tableCell", para(text(`Row ${i} left`))),
          cell("tableCell", para(text(`Row ${i} right`))),
        ]),
      ),
    ],
  };
  const paged = await PDFDocument.load(await (await exportPdf(many)).arrayBuffer());
  expect(paged.getPageCount()).toBeGreaterThan(1);
}, 30_000);
it("moves an image that does not fit the rest of the page onto a new page", async () => {
  const p = mediaProject();
  p.entries[0].content = {
    type: "doc",
    content: [para(text("Intro")), image(PNG_ID, { width: 600, height: 600 }), image(PNG_ID, { width: 600, height: 600 })],
  };
  const pdf = await PDFDocument.load(
    await (await exportPdf(p, undefined, imageAssets())).arrayBuffer(),
  );
  expect(pdf.getPageCount()).toBe(2);
}, 30_000);
it("throws instead of clipping a table row taller than a page", async () => {
  const p = mediaProject();
  const long = Array.from({ length: 400 }, (_, i) => para(text(`Line ${i}`)));
  p.entries[0].content = { type: "doc", content: [table([cell("tableCell", ...long)])] };
  await expect(exportPdf(p)).rejects.toThrow("taller than one PDF page");
  // DOCX can still flow it.
  await expect(exportDocx(p)).resolves.toBeInstanceOf(Blob);
}, 30_000);
// T054: section titles and the project title in Word and PDF.
function titledProject() {
  const p = fixture();
  p.title = "Lighthouse Letters";
  p.entries[0].title = "Opening";
  p.entries.push({
    ...p.entries[0],
    id: "second",
    title: "Second Watch",
    content: { type: "doc", content: [para(text("Second section body."))] },
  });
  p.order.push("second");
  return p;
}
const headingTexts = (p: ReturnType<typeof fixture>) =>
  documentBlocks(p)
    .blocks.filter((b) => b.kind === "heading")
    .map((b) => `${b.level}:${b.runs.map((r) => r.text).join("")}`);
const docxXml = async (p: ReturnType<typeof fixture>) =>
  (await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer()))
    .file("word/document.xml")!
    .async("string");
it("puts the project title and each section title in the shared document as headings", () => {
  expect(headingTexts(titledProject())).toEqual([
    "1:Lighthouse Letters",
    "2:Opening",
    "2:Second Watch",
  ]);
  const blocks = documentBlocks(titledProject()).blocks;
  // Each section title sits directly before that section's own content.
  expect(blocks.map((b) => (b.kind === "heading" ? "H" : b.kind))).toEqual([
    "H", "H", "paragraph", "pageBreak", "paragraph", "H", "paragraph",
  ]);
});
it("leaves untitled sections and untitled projects without a heading", () => {
  const p = titledProject();
  p.title = "  ";
  p.entries[1].title = "";
  expect(headingTexts(p)).toEqual(["2:Opening"]);
});
it("Chicago keeps the project title and the title-page section's title off the page", () => {
  const p = titledProject();
  p.templateId = "chicago";
  // The first section is the title page; later sections keep their headings.
  expect(headingTexts(p)).toEqual(["2:Second Watch"]);
});
it("Chicago PDF page 1 does not print the first section's title", async () => {
  const p = titledProject();
  p.templateId = "chicago";
  const drawn: { text: string; page: number }[] = [];
  const real = PDFPage.prototype.drawText;
  vi.spyOn(PDFPage.prototype, "drawText").mockImplementation(function (this: PDFPage, t, o) {
    drawn.push({ text: t, page: this.doc.getPages().indexOf(this) });
    return real.call(this, t, o);
  });
  try {
    await exportPdf(p);
  } finally {
    vi.restoreAllMocks();
  }
  const page1 = drawn.filter((d) => d.page === 0).map((d) => d.text).join("");
  expect(page1).toContain("Writing with a note.");
  expect(page1).not.toContain("Opening");
  expect(page1).not.toContain("Lighthouse Letters");
  expect(drawn.filter((d) => d.page > 0).map((d) => d.text).join("")).toContain("Second Watch");
}, 30_000);
it("Markdown and DOCX name the same project and section titles", () => {
  const p = titledProject();
  const markdownTitles = projectMarkdown(p)
    .split("\n")
    .filter((l) => /^#{1,2} /.test(l))
    .map((l) => l.replace(/^#{1,2} /, ""))
    .filter((t) => t !== "Notes" && t !== "Bibliography");
  expect(headingTexts(p).map((h) => h.replace(/^\d:/, ""))).toEqual(markdownTitles);
});
it("DOCX writes the project title as Heading1 and each section title as Heading2", async () => {
  const xml = await docxXml(titledProject());
  const headingParagraph = (style: string, title: string) =>
    new RegExp(`<w:p>(?:(?!</w:p>)[\\s\\S])*<w:pStyle w:val="${style}"/>(?:(?!</w:p>)[\\s\\S])*${title}`);
  expect(xml).toMatch(headingParagraph("Heading1", "Lighthouse Letters"));
  expect(xml).toMatch(headingParagraph("Heading2", "Opening"));
  expect(xml).toMatch(headingParagraph("Heading2", "Second Watch"));
  expect(xml.indexOf("Lighthouse Letters")).toBeLessThan(xml.indexOf("Opening"));
  expect(xml.indexOf("Opening")).toBeLessThan(xml.indexOf("Writing with a note."));
  expect(xml.indexOf("Second Watch")).toBeLessThan(xml.indexOf("Second section body."));
});
it("PDF page 1 prints the project title and the first section title, in order", async () => {
  const drawn: { text: string; page: number }[] = [];
  const real = PDFPage.prototype.drawText;
  vi.spyOn(PDFPage.prototype, "drawText").mockImplementation(function (this: PDFPage, t, o) {
    drawn.push({ text: t, page: this.doc.getPages().indexOf(this) });
    return real.call(this, t, o);
  });
  try {
    await exportPdf(titledProject());
  } finally {
    vi.restoreAllMocks();
  }
  const page1 = drawn.filter((d) => d.page === 0).map((d) => d.text).join("");
  expect(page1).toContain("Lighthouse Letters");
  expect(page1.indexOf("Lighthouse Letters")).toBeLessThan(page1.indexOf("Opening"));
  expect(page1.indexOf("Opening")).toBeLessThan(page1.indexOf("Writing with a note."));
  expect(drawn.filter((d) => d.page > 0).map((d) => d.text).join("")).toContain("Second Watch");
}, 30_000);
// Pre-fix hashes: produced by the pre-T054 documentBlocks (HEAD 72732d8) on this exact project.
const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
const UNTITLED_CHICAGO = {
  docxDocument: "fc5b5e3b03a8545addf29631ae2dcbcdd4ed94a9f6edee5d426fc01468dce660",
  pdfPages: 3,
  pdfContent: "05e78737d83548047c4afa7aa2e8fbf05e24c5c81b79da20cdc9a3e1c408c09f",
};
it("a Chicago project whose only section has no title exports exactly as before", async () => {
  const p = fixture();
  p.templateId = "chicago";
  p.entries[0].title = "";
  const got = { docxDocument: sha256(await docxXml(p)) } as Record<string, unknown>;
  const pdf = await PDFDocument.load(await (await exportPdf(p)).arrayBuffer());
  const streams = pdf.getPages().flatMap((page) => {
    const contents = page.node.Contents();
    const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
    return refs.map((r) =>
      new TextDecoder("latin1").decode(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()),
    );
  });
  // pdf-lib names font resources with a random suffix; strip it before hashing.
  got.pdfPages = pdf.getPageCount();
  got.pdfContent = sha256(streams.join("\n").replace(/\/([A-Za-z]+)-[0-9]+ /g, "/$1 "));
  expect(got).toEqual(UNTITLED_CHICAGO);
}, 30_000);
// T053: consecutive PDF images keep a gap instead of touching.
it("leaves at least 12 pt between two stacked PDF images and keeps a single image's page count", async () => {
  const p = mediaProject();
  p.entries[0].content = {
    type: "doc",
    content: [image(PNG_ID, { width: 100, height: 100 }), image(PNG_ID, { width: 100, height: 100 })],
  };
  const drawn: { y: number; height: number }[] = [];
  const realDrawImage = PDFPage.prototype.drawImage;
  const spy = vi.spyOn(PDFPage.prototype, "drawImage").mockImplementation(function (this: PDFPage, img, o) {
    drawn.push({ y: o!.y!, height: o!.height! });
    return realDrawImage.call(this, img, o);
  });
  try {
    const pdf = await PDFDocument.load(await (await exportPdf(p, undefined, imageAssets())).arrayBuffer());
    expect(pdf.getPageCount()).toBe(1);
    expect(drawn).toHaveLength(2);
    // Page y grows upward: the first image's bottom edge is drawn[0].y, the second's top edge is y + height.
    const gap = drawn[0].y - (drawn[1].y + drawn[1].height);
    expect(gap).toBeGreaterThanOrEqual(12);
    // A single image after a paragraph still exports to one page.
    p.entries[0].content = { type: "doc", content: [para(text("Intro")), image(PNG_ID, { width: 100, height: 100 })] };
    const single = await PDFDocument.load(await (await exportPdf(p, undefined, imageAssets())).arrayBuffer());
    expect(single.getPageCount()).toBe(1);
  } finally {
    spy.mockRestore();
  }
}, 30_000);

// MY27 matrix: two sections, three notes (section one has two, section two has one), all four combinations.
function twoSectionNotes(notes: "foot" | "end", noteNumbering: "continuous" | "per-section") {
  const p = newProject("Matrix project");
  p.research = {
    sources: [],
    notes: [],
    footnotes: [
      { id: "x1", text: "Alpha note." },
      { id: "x2", text: "Beta note." },
      { id: "x3", text: "Gamma note." },
    ],
  };
  const body = (label: string, ids: string[]) => ({
    type: "doc",
    content: ids.map((id) => ({
      type: "paragraph",
      content: [{ type: "text", text: `${label} ${id}.` }, { type: "footnoteReference", attrs: { id } }],
    })),
  });
  p.entries[0].title = "First section";
  p.entries[0].content = body("Body", ["x1", "x2"]);
  p.entries.push({ ...p.entries[0], id: "second", title: "Second section", content: body("Body", ["x3"]) });
  p.order = [p.entries[0].id, "second"];
  p.documentSettings = { ...p.documentSettings, notes, noteNumbering };
  return p;
}

const combos = [
  ["foot", "continuous", [1, 2, 3]],
  ["foot", "per-section", [1, 2, 1]],
  ["end", "continuous", [1, 2, 3]],
  ["end", "per-section", [1, 2, 1]],
] as const;

for (const [notes, numbering, numbers] of combos) {
  it(`two sections, three notes: ${notes} + ${numbering} number the body and the notes in order`, async () => {
    const p = twoSectionNotes(notes, numbering);
    const d = documentBlocks(p);
    expect(d.notes.map((n) => n.number)).toEqual(numbers);
    expect(d.notes.map((n) => n.parts.map((part) => part.text).join(""))).toEqual(["Alpha note.", "Beta note.", "Gamma note."]);
    const markerRuns = d.blocks
      .flatMap((block) => block.runs)
      .filter((run) => run.superscript && /^\d+$/.test(run.text));
    expect(markerRuns.map((run) => Number(run.text))).toEqual(numbers);

    const zip = await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer());
    const document = await zip.file("word/document.xml")!.async("text");
    // One Word page-number restart at most: restarting notes must not restart page numbers.
    expect(document.match(/<w:pgNumType\b[^>]*w:start=/g) ?? []).toHaveLength(1);
    const names = ["Alpha note.", "Beta note.", "Gamma note."];
    const plainNotes = notes === "end" && numbering === "per-section";
    if (plainNotes) {
      // Word uses the PDF's form: plain superscript markers and a Notes section at the end.
      expect((await zip.file("word/endnotes.xml")?.async("text")) ?? "").not.toContain("Alpha note.");
      expect(document).not.toContain("<w:endnoteReference");
      expect(document).not.toContain("<w:footnoteReference");
      const paragraphs = [...document.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map((m) => m[0]);
      const text = (xml: string) => [...xml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]).join("");
      const after = paragraphs.slice(paragraphs.findIndex((x) => text(x) === "Notes"));
      expect(after.map(text).filter((t) => t)).toEqual([
        "Notes", "First section", "1. Alpha note.", "2. Beta note.", "Second section", "1. Gamma note.",
      ]);
      const heading = after.filter((x) => text(x) === "First section" || text(x) === "Second section");
      expect(heading.every((x) => !/superscript|vertAlign/.test(x))).toBe(true);
      expect(after.filter((x) => /<w:vertAlign w:val="superscript"\/>/.test(x))).toHaveLength(3);
    } else {
      const part = notes === "end" ? "endnotes" : "footnotes";
      const other = notes === "end" ? "footnote" : "endnote";
      const refs = document.match(new RegExp(`<w:${notes === "end" ? "endnote" : "footnote"}Reference\\b`, "g")) ?? [];
      expect(refs).toHaveLength(3);
      expect(document).not.toContain(`<w:${other}Reference`);
      const xml = await zip.file(`word/${part}.xml`)!.async("text");
      const at = names.map((t) => xml.indexOf(t));
      expect(at.every((i) => i >= 0)).toBe(true);
      expect([...at].sort((a, b) => a - b)).toEqual(at);
      expect(document.includes('<w:numRestart w:val="eachSect"/>')).toBe(numbering === "per-section");
      expect(document.includes(">Notes</w:t>")).toBe(notes === "end");
      // Word's default for endnotes is roman numerals; the export asks for 1, 2, 3.
      expect(document.includes('<w:numFmt w:val="decimal"/>')).toBe(notes === "end");
    }

    const drawn: string[] = [];
    const real = PDFPage.prototype.drawText;
    vi.spyOn(PDFPage.prototype, "drawText").mockImplementation(function (this: PDFPage, value, options) {
      drawn.push(value);
      return real.call(this, value, options);
    });
    try {
      await exportPdf(p);
    } finally {
      vi.restoreAllMocks();
    }
    const all = drawn.join("");
    const pos = ["Alpha note.", "Beta note.", "Gamma note."].map((t) => all.indexOf(t));
    expect(pos.every((i) => i >= 0)).toBe(true);
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
    // Numbers beside each note, in order: "1.Alpha note." style, as drawn.
    expect(all).toContain(`${numbers[0]}. Alpha note.`);
    expect(all).toContain(`${numbers[1]}. Beta note.`);
    expect(all).toContain(`${numbers[2]}. Gamma note.`);
    if (notes === "end") {
      expect(all.indexOf("Notes")).toBeGreaterThan(all.indexOf("Body x3."));
      expect(all.indexOf("Alpha note.")).toBeGreaterThan(all.indexOf("Notes"));
      const heading = (title: string) => all.indexOf(title, all.indexOf("Notes"));
      if (numbering === "per-section") {
        expect(heading("First section")).toBeGreaterThan(-1);
        expect(heading("Second section")).toBeGreaterThan(heading("First section"));
        expect(heading("Gamma note.")).toBeGreaterThan(heading("Second section"));
      } else {
        expect(heading("First section")).toBe(-1);
      }
    } else {
      expect(all).not.toContain("Notes");
    }
  }, 30_000);
}
