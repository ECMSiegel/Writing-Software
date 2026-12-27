import { describe, expect, it, vi } from "vitest";
import { newProject } from "../model";
import {
  bundledFontDataUrls,
  decodeFontDataUrl,
} from "./fonts";
import type { ExportFontSource } from "./fontSource";
import { exportPdf } from "./pdf";
import { PDFDict, PDFDocument, PDFName, PDFPage } from "pdf-lib";
import { drawnText, pageStreams } from "./pdfParts";
import { wordParts } from "./wordParts";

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

  it("requests the run's bold style, and a missing glyph does not make the export fail", async () => {
    const resolve = vi.fn<ExportFontSource["resolve"]>(async () => ({
      bytes: notoSerifLatin,
      family: "Test Face",
      exact: true,
      embedding: "installable",
    }));
    await exportPdf(
      project("A Ελληνικά", '"Test Face", sans-serif', true),
      undefined,
      undefined,
      source(resolve),
    );

    expect(resolve).toHaveBeenCalledWith("Test Face", true, false);
  });

  it("prints a plain page number in the bundled face, not in the chosen font a word of the text uses", async () => {
    const input = project("plain ");
    input.entries[0].content.content![0].content!.push({
      type: "text",
      text: "heavy",
      marks: [{ type: "textFormat", attrs: { fontFamily: '"Test Face", sans-serif' } }, { type: "bold" }],
    });
    const faces: Record<string, string> = {};
    const real = PDFPage.prototype.drawText;
    const spy = vi.spyOn(PDFPage.prototype, "drawText").mockImplementation(function (this: PDFPage, value, options) {
      faces[value] = options?.font?.name ?? "";
      return real.call(this, value, options);
    });
    try {
      const chosen = decodeFontDataUrl(bundledFontDataUrls["mono:bold:latin"]!);
      await exportPdf(input, undefined, undefined, source(async () => ({ bytes: chosen, family: "Test Face", exact: true, embedding: "installable" })));
    } finally {
      spy.mockRestore();
    }
    expect(faces.heavy).toBe("Cousine-Bold");
    expect(faces["1"]).toBe(faces["plain"]);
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

      expect(pageStreams(await PDFDocument.load(actual))).toBe(
        pageStreams(await PDFDocument.load(baseline)),
      );
      expect(await fontCount(actual)).toBe(await fontCount(baseline));
    },
  );
});

describe("PDF document font (MY30)", () => {
  it("gives every body run the document font", async () => {
    const { withDocumentFont } = await import("./pdf/fonts");
    const out = withDocumentFont(
      [{ kind: "paragraph", runs: [{ text: "Body" }, { text: "Bold", bold: true, fontFamily: "Verdana" }] }] as never,
      "Georgia",
    );
    expect(out[0].runs.map((r: { fontFamily?: string }) => r.fontFamily)).toEqual(["Georgia", "Verdana"]);
  });
});

it.each(["the document", "a few words"])("names the font of %s when its licence keeps it out and no other font has the letters", async (of) => {
  const p = project("\u0E44\u0E17\u0E22", of === "a few words" ? "Test Face" : undefined);
  if (of === "the document") p.documentSettings = { ...p.documentSettings, font: "Test Face" } as typeof p.documentSettings;
  const face = source(async () => ({ bytes: notoSerifLatin, family: "Test Face", exact: true, embedding: "restricted" }));
  const refused = exportPdf(p, undefined, undefined, face);
  await expect(refused).rejects.toThrow("Test Face's licence does not allow embedding");
  await expect(refused).rejects.toThrow("or choose Typst under PDF engine in Settings > Writing.");
});

it("does not blame that font for letters in the page header, which is never drawn in it", async () => {
  const p = project("Latin");
  p.documentSettings = { ...p.documentSettings, font: "Test Face", pageHeaderText: "\u0E44\u0E17\u0E22" } as typeof p.documentSettings;
  const face = source(async () => ({ bytes: notoSerifLatin, family: "Test Face", exact: true, embedding: "restricted" }));
  await expect(exportPdf(p, undefined, undefined, face)).rejects.toThrow("This text needs script shaping or a font glyph");
});

describe("PDF chosen typeface in the notes, bibliography and contents (R09-g)", () => {
  it.each(["foot", "end"] as const)("draws all of them in it, with %s notes", async (notes) => {
    const { parityProject } = await import("./parityFixture");
    const face = source(async () => ({ bytes: notoSansLatin, family: "Test Face", exact: true, embedding: "installable" }));
    const { pieces } = await drawnText(parityProject("blank", { font: "Test Face", notes }), undefined, undefined, face);
    // Everything between the margins: the header words and page number keep the bundled face.
    const drawn = pieces.filter((d) => d.y > 72 && d.y < 720).map((d) => `${d.face.split("-")[0]} ${d.text}`);
    for (const word of ["Contents", "Bibliography", "Smith,", "Book", "Press,", "1", "........"])
      expect(drawn.some((d) => d.includes(word)), word).toBe(true);
    expect(drawn.filter((d) => !d.startsWith("Arimo "))).toEqual([]);
  });

  // The words would print in the wrong order: the export draws every line from the left.
  it("refuses Hebrew in the note, though the typeface has the letters", async () => {
    const { parityProject } = await import("./parityFixture");
    const { readFile } = await import("node:fs/promises");
    const hebrew = new Uint8Array(await readFile("node_modules/@fontsource/arimo/files/arimo-hebrew-400-normal.woff"));
    const face = source(async () => ({ bytes: hebrew, family: "Test Face", exact: true, embedding: "installable" }));
    const words = "\u05E9\u05DC\u05D5\u05DD \u05E2\u05D5\u05DC\u05DD";
    const p = parityProject("blank", { font: "Test Face" });
    p.research!.footnotes[0].text = words;
    await expect(exportPdf(p, undefined, undefined, face)).rejects.toThrow("needs script shaping");
  });
});

describe("the on-screen font never reaches an export (MY30b)", () => {
  it("Word and the PDF blocks are identical with and without screenFont", async () => {
    const { createExportFixture } = await import("./export-fixtures");
    const { exportDocx } = await import("./docx");
    const { documentBlocks } = await import("./document");
    const base = createExportFixture();
    const screen = { ...base, documentSettings: { ...base.documentSettings!, screenFont: "Source Sans 3" } };
    const parts = async (p: typeof base) => wordParts(await exportDocx(p)).then((w) => [w.document, w.styles]);
    expect(await parts(screen)).toEqual(await parts(base));
    expect(documentBlocks(screen).blocks).toEqual(documentBlocks(base).blocks);
  });
});
