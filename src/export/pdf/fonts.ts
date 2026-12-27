import fontkit from "@pdf-lib/fontkit";
import type { PDFDocument, PDFFont } from "pdf-lib";
import type { Block, Inline } from "../document";
import {
  bundledFontDataUrls,
  decodeFontDataUrl,
  type PdfFontFamily,
  type PdfFontKey,
  type PdfFontShard,
  type PdfFontStyle,
} from "../fonts";
import type { ExportFontSource } from "../fontSource";
import { styleOf } from "../../fonts/types";
import { primaryFamily } from "../../fonts/names";

export type PdfFontBytes = Partial<Record<PdfFontKey, Uint8Array>>;

// Loads the bundled and custom fonts for an export and hands back the shaping helpers.
export async function loadFonts(
  pdf: PDFDocument,
  family: PdfFontFamily,
  injectedFontBytes: PdfFontBytes | undefined,
  fontSource: ExportFontSource,
  docBlocks: Block[],
  /** The document's typeface, when its licence keeps it out of the PDF. */
  refusedFont?: string,
) {
  const styleFor = (r: Inline): PdfFontStyle => styleOf(r.bold, r.italic);
  // Parsed font files: what each one holds.
  const parsed = new Map<PdfFontKey, ReturnType<typeof fontkit.create>>();
  const customKeys = new Map<string, PdfFontKey>();
  const refused = new Set(refusedFont ? [refusedFont] : []); // families whose licence keeps them out of a PDF
  const embeddedFonts = new Map<PdfFontKey, PDFFont>();
  const bytesOf = (key: PdfFontKey) =>
    injectedFontBytes?.[key] ??
    (bundledFontDataUrls[key] ? decodeFontDataUrl(bundledFontDataUrls[key]!) : undefined);
  const shards: PdfFontShard[] = [
    "latin",
    "latin-ext",
    "greek",
    "greek-ext",
    "cyrillic",
    "cyrillic-ext",
  ];
  const tripleKey = (family: string, bold: boolean, italic: boolean) =>
    JSON.stringify([family, bold, italic]);
  const requested = new Map<string, { family: string; bold: boolean; italic: boolean }>();
  const collectRequests = (block: Block, bold = false) => {
    for (const run of block.runs) {
      if (!run.fontFamily) continue;
      const familyName = primaryFamily(run.fontFamily);
      const requestBold = !!run.bold || bold;
      const requestKey = tripleKey(familyName, requestBold, !!run.italic);
      requested.set(requestKey, {
        family: familyName,
        bold: requestBold,
        italic: !!run.italic,
      });
    }
    block.table?.rows.forEach((row) =>
      row.forEach((cell) => cell.blocks.forEach((nested) => collectRequests(nested, cell.header))),
    );
  };
  docBlocks.forEach((block) => collectRequests(block));
  for (const [requestKey, request] of requested) {
    try {
      const resolved = await fontSource.resolve(
        request.family,
        request.bold,
        request.italic,
      );
      if (resolved?.embedding === "restricted") refused.add(request.family);
      if (!resolved || resolved.embedding === "restricted") continue;
      const key = `custom:${customKeys.size}` as PdfFontKey;
      const font = fontkit.create(resolved.bytes);
      const embedded = await pdf.embedFont(resolved.bytes, { subset: true });
      parsed.set(key, font);
      customKeys.set(requestKey, key);
      embeddedFonts.set(key, embedded);
    } catch {
      // Keep the existing bundled-font output when a font cannot be loaded.
    }
  }
  // The web version has no other engine to choose.
  const otherWays = "export it as DOCX" +
    (import.meta.env.VITE_FOLIO_HOME === "web" ? "." : ", or choose Typst under PDF engine in Settings > Writing.");
  const shapeError = () =>
    new Error(
      `PDF export currently supports Latin, Greek, and Cyrillic text. This text needs script shaping or a font glyph the bundled fonts do not provide; ${otherWays}`,
    );
  // A bundled file, read the first time a letter is looked for in it.
  const fontOf = (key: PdfFontKey) => {
    const bytes = parsed.has(key) ? undefined : bytesOf(key);
    if (bytes) parsed.set(key, fontkit.create(bytes));
    return parsed.get(key);
  };
  // The file a character is drawn from: the chosen family's, else Arimo's, then Tinos's (Mono lacks several
  // hundred letters), in the run's style or the nearest one that face has.
  const keyFor = (character: string, r: Inline, useCustomFont: boolean): PdfFontKey => {
    const cp = character.codePointAt(0)!;
    for (const face of [family, "sans", "serif"] as const)
      for (const shard of shards) {
        if (!fontOf(`${face}:regular:${shard}`)?.characterSet.includes(cp)) continue;
        const styled = `${face}:${styleFor(r)}:${shard}` as PdfFontKey;
        const key =
          bundledFontDataUrls[styled] || injectedFontBytes?.[styled]
            ? styled
            : (`${face}:${r.bold ? "bold" : "regular"}:${shard}` as PdfFontKey);
        // fontkit cannot measure some blank glyphs (Arimo's non-breaking space): the next face draws those.
        if (character !== " " && /\s/.test(character))
          try {
            void fontOf(key)!.layout(character).glyphs[0].advanceWidth;
          } catch {
            continue;
          }
        return key;
      }
    const asked = r.fontFamily ? primaryFamily(r.fontFamily) : refusedFont;
    if (useCustomFont && asked && refused.has(asked))
      throw new Error(`${asked}'s licence does not allow embedding, and the fonts used in its place do not have all of its letters. Choose another font for this text, ${otherWays}`);
    throw shapeError();
  };
  const segment = (r: Inline, useCustomFont = true): Inline[] => {
    if (r.lineBreak || !r.text) return [r];
    const chunks: Inline[] = [];
    const requestedKey = useCustomFont && r.fontFamily
      ? customKeys.get(
          tripleKey(primaryFamily(r.fontFamily), !!r.bold, !!r.italic),
        )
      : undefined;
    // A tab is drawn as four spaces: no font has a glyph for it. Zero-width spaces and marks draw nothing.
    for (const character of Array.from(r.text.replace(/\t/g, "    ").replace(/[\u200B\uFEFF]/g, ""))) {
      // A line end inside the text (a code block) is never drawn: wrap() ends the line there. It needs no glyph.
      if (character === "\n") {
        const before = chunks.at(-1);
        if (before) before.text += character;
        else chunks.push({ ...r, text: character, fontFamily: `${family}:regular:latin` as PdfFontKey });
        continue;
      }
      if (
        requestedKey &&
        parsed.get(requestedKey)?.characterSet.includes(character.codePointAt(0)!)
      ) {
        const previous = chunks.at(-1);
        if (previous?.fontFamily === requestedKey) previous.text += character;
        else chunks.push({ ...r, text: character, fontFamily: requestedKey });
        continue;
      }
      const actualKey = keyFor(character, r, useCustomFont);
      const previous = chunks.at(-1);
      if (previous?.fontFamily === actualKey) previous.text += character;
      else chunks.push({ ...r, text: character, fontFamily: actualKey });
    }
    return chunks;
  };
  // Embeds every font the runs use; call it once the runs are known.
  const embedUsed = async (runs: Inline[]) => {
    const usedKeys = [
      ...new Set<PdfFontKey>([
        `${family}:regular:latin`,
        ...runs
          .map((r) => r.fontFamily)
          .filter((key): key is PdfFontKey => !!key),
      ]),
    ];
    for (const key of usedKeys) {
      if (embeddedFonts.has(key)) continue;
      const bytes = bytesOf(key);
      if (!bytes) throw shapeError();
      embeddedFonts.set(key, await pdf.embedFont(bytes, { subset: true }));
    }
  };
  const font = (r: Inline): PDFFont => {
    const key = r.fontFamily as PdfFontKey | undefined;
    const embedded = key ? embeddedFonts.get(key) : undefined;
    if (!embedded) throw shapeError();
    return embedded;
  };
  return { segment, shapeError, font, embedUsed };
}

/** The run in the document font, unless it has a font of its own or nothing to draw. */
export const inFamily = (run: Inline, family: string): Inline =>
  run.fontFamily || run.lineBreak || !run.text ? run : { ...run, fontFamily: family };

/** The same blocks, table cells included, with every run changed. */
export function mapRuns(blocks: Block[], change: (run: Inline, block: Block) => Inline): Block[] {
  return blocks.map((block) => ({
    ...block,
    runs: block.runs.map((run) => change(run, block)),
    ...(block.table
      ? {
          table: {
            ...block.table,
            rows: block.table.rows.map((row) =>
              row.map((cell) => ({ ...cell, blocks: mapRuns(cell.blocks, change) })),
            ),
          },
        }
      : {}),
  }));
}

/** Gives every run of these blocks without its own font the document font. */
export const withDocumentFont = (blocks: Block[], family: string): Block[] =>
  mapRuns(blocks, (run) => inFamily(run, family));
