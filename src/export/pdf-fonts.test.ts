import { describe, expect, it, vi } from "vitest";
import { newProject } from "../model";
import {
  bundledFontDataUrls,
  decodeFontDataUrl,
} from "./fonts";
import type { ExportFontSource } from "./fontSource";
import { exportPdf } from "./pdf";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  type PDFRawStream,
} from "pdf-lib";
import { decodePDFRawStream } from "pdf-lib/cjs/core/index.js";

const notoSerifLatin = decodeFontDataUrl(
  bundledFontDataUrls["serif:regular:latin"]!,
);
const notoSansLatin = decodeFontDataUrl(
  bundledFontDataUrls["sans:regular:latin"]!,
);

function project(text: string, fontFamily?: string, bold = false) {
  const result = newProject("PDF font test");
  result.entries[0].content = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text,
            ...(fontFamily
              ? {
                  marks: [
                    {
                      type: "textFormat",
                      attrs: { fontFamily },
                    },
                    ...(bold ? [{ type: "bold" }] : []),
                  ],
                }
              : {}),
          },
        ],
      },
    ],
  };
  return result;
}

const source = (resolve: ExportFontSource["resolve"]): ExportFontSource => ({
  resolve,
});

async function fontCount(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  return pdf.getPages().reduce((total, page) => {
    const resources = page.node.Resources();
    if (!resources) throw new Error("PDF page has no font resources");
    const fonts = resources.lookup(PDFName.of("Font"), PDFDict);
    return total + fonts.keys().length;
  }, 0);
}

async function normalizedPageStreams(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  return pdf
    .getPages()
    .flatMap((page) => {
      const contents = page.node.Contents();
      const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
      return refs.map((ref) =>
        new TextDecoder("latin1")
          .decode(
            decodePDFRawStream(
              pdf.context.lookup(ref) as PDFRawStream,
            ).decode(),
          )
          .replace(/\/([A-Za-z]+)-[0-9]+ /g, "/$1 "),
      );
    })
    .join("\n");
}

describe("PDF document fonts", () => {
  it("embeds one custom font for an applied font-family run", async () => {
    const withFont = project("BA");
    withFont.entries[0].content.content![0].content = [
      { type: "text", text: "B" },
      {
        type: "text",
        text: "A",
        marks: [
          {
            type: "textFormat",
            attrs: { fontFamily: '"Test Face", sans-serif' },
          },
        ],
      },
    ];
    const withoutFont = project("BA");
    const resolve = vi.fn<ExportFontSource["resolve"]>(async () => ({
      bytes: notoSansLatin,
      family: "Test Face",
      exact: true,
      embedding: "installable",
    }));
    const fontSource = source(resolve);
    const pdfWithFont = new Uint8Array(
      await (await exportPdf(withFont, undefined, undefined, fontSource)).arrayBuffer(),
    );
    const pdfWithoutFont = new Uint8Array(
      await (await exportPdf(withoutFont)).arrayBuffer(),
    );

    expect(resolve).toHaveBeenCalledWith("Test Face", false, false);
    expect(await fontCount(pdfWithFont)).toBe(
      (await fontCount(pdfWithoutFont)) + 1,
    );
  });

  it("requests the run's bold style and falls back for a missing glyph", async () => {
    const resolve = vi.fn<ExportFontSource["resolve"]>(async () => ({
      bytes: notoSerifLatin,
      family: "Test Face",
      exact: true,
      embedding: "installable",
    }));
    const result = await exportPdf(
      project("A Ελληνικά", '"Test Face", sans-serif', true),
      undefined,
      undefined,
      source(resolve),
    );

    expect(resolve).toHaveBeenCalledWith("Test Face", true, false);
    await expect(result.arrayBuffer()).resolves.toBeInstanceOf(ArrayBuffer);
  });

  it.each(["null", "rejects"] as const)(
    "keeps the existing PDF output when the font source %s",
    async (outcome) => {
      const input = project("Same bundled output", '"Test Face", sans-serif');
      const baseline = new Uint8Array(
        await (await exportPdf(input)).arrayBuffer(),
      );
      const fontSource = source(async () => {
        if (outcome === "rejects") throw new Error("unavailable");
        return null;
      });
      const actual = new Uint8Array(
        await (await exportPdf(input, undefined, undefined, fontSource)).arrayBuffer(),
      );

      expect(await normalizedPageStreams(actual)).toBe(
        await normalizedPageStreams(baseline),
      );
      expect(await fontCount(actual)).toBe(await fontCount(baseline));
    },
  );
});

describe("PDF document typeface verdict (MY30)", () => {
  it("is ok for a font file that may be embedded", async () => {
    const { pdfTypefaceVerdict } = await import("./pdf/fonts");
    const verdict = pdfTypefaceVerdict("Georgia", {
      bytes: notoSerifLatin,
      family: "Georgia",
      exact: true,
      embedding: "installable",
    });
    expect(verdict).toEqual({ ok: true, family: "Georgia" });
  });
  it("says why a licence-restricted font falls back", async () => {
    const { pdfTypefaceVerdict } = await import("./pdf/fonts");
    const verdict = pdfTypefaceVerdict("Georgia", {
      bytes: notoSerifLatin,
      family: "Georgia",
      exact: true,
      embedding: "restricted",
    });
    expect(verdict.ok).toBe(false);
    expect(verdict.ok ? "" : verdict.reason).toMatch(/licen[cs]e/i);
  });
  it("says why a missing or collection font falls back", async () => {
    const { pdfTypefaceVerdict } = await import("./pdf/fonts");
    const verdict = pdfTypefaceVerdict("Futura", null);
    expect(verdict.ok).toBe(false);
    expect(verdict.ok ? "" : verdict.reason).toMatch(/collection|not installed/i);
  });
  it("gives every body run the document font and leaves notes alone", async () => {
    const { withDocumentFont } = await import("./pdf/fonts");
    const out = withDocumentFont(
      [{ kind: "paragraph", runs: [{ text: "Body" }, { text: "Bold", bold: true, fontFamily: "Verdana" }] }] as never,
      "Georgia",
    );
    expect(out[0].runs.map((r: { fontFamily?: string }) => r.fontFamily)).toEqual(["Georgia", "Verdana"]);
  });
});

describe("PDF chosen typeface in the notes, bibliography and contents (R09-g)", () => {
  it.each(["foot", "end"] as const)("draws all of them in it, with %s notes", async (notes) => {
    const { PDFPage } = await import("pdf-lib");
    const { parityProject } = await import("./parityFixture");
    const real = PDFPage.prototype.drawText;
    // Everything between the margins: the header words and page number keep the bundled face.
    const drawn: string[] = [];
    const spy = vi.spyOn(PDFPage.prototype, "drawText").mockImplementation(function (this: import("pdf-lib").PDFPage, value, options) {
      if (options!.y! > 72 && options!.y! < 720) drawn.push(`${options!.font!.name.split("-")[0]} ${value}`);
      return real.call(this, value, options);
    });
    const face = source(async () => ({ bytes: notoSansLatin, family: "Test Face", exact: true, embedding: "installable" }));
    try {
      await exportPdf(parityProject("blank", { font: "Test Face", notes }), undefined, undefined, face);
    } finally {
      spy.mockRestore();
    }
    for (const word of ["Contents", "Bibliography", "Smith,", "Book", "Press,", "1", "........"])
      expect(drawn.some((d) => d.includes(word)), word).toBe(true);
    expect(drawn.filter((d) => !d.startsWith("Arimo "))).toEqual([]);
  });

  // The words would print in the wrong order: the export draws every line from the left.
  it.each(["note", "contents", "bibliography"])("refuses Hebrew in the %s, though the typeface has the letters", async (where) => {
    const { parityProject } = await import("./parityFixture");
    const { readFile } = await import("node:fs/promises");
    const hebrew = new Uint8Array(await readFile("node_modules/@fontsource/arimo/files/arimo-hebrew-400-normal.woff"));
    const face = source(async () => ({ bytes: hebrew, family: "Test Face", exact: true, embedding: "installable" }));
    const words = "\u05E9\u05DC\u05D5\u05DD \u05E2\u05D5\u05DC\u05DD";
    const p = parityProject("blank", { font: "Test Face" });
    if (where === "note") p.research!.footnotes[0].text = words;
    if (where === "bibliography") p.research!.sources[0].title = words;
    if (where === "contents")
      p.entries[1].content = { type: "doc", content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: words }] }] };
    await expect(exportPdf(p, undefined, undefined, face)).rejects.toThrow("needs script shaping");
  });
});

describe("the on-screen font never reaches an export (MY30b)", () => {
  it("Word and the PDF blocks are identical with and without screenFont", async () => {
    const { createExportFixture } = await import("./export-fixtures");
    const { exportDocx } = await import("./docx");
    const { documentBlocks } = await import("./document");
    const JSZip = (await import("jszip")).default;
    const base = createExportFixture();
    const screen = { ...base, documentSettings: { ...base.documentSettings!, screenFont: "Source Sans 3" } };
    const parts = async (p: typeof base) => {
      const zip = await JSZip.loadAsync(await (await exportDocx(p)).arrayBuffer());
      return Promise.all(["word/document.xml", "word/styles.xml"].map((f) => zip.file(f)!.async("text")));
    };
    expect(await parts(screen)).toEqual(await parts(base));
    expect(documentBlocks(screen).blocks).toEqual(documentBlocks(base).blocks);
  });
});
