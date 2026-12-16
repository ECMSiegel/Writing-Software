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
import type { ExportFontSource, ResolvedFont } from "../fontSource";
import { primaryFamily } from "../../fonts/names";

export type PdfFontBytes = Partial<Record<PdfFontKey, Uint8Array>>;

// Loads the bundled and custom fonts for an export and hands back the shaping helpers.
export async function loadFonts(
  pdf: PDFDocument,
  family: PdfFontFamily,
  injectedFontBytes: PdfFontBytes | undefined,
  fontSource: ExportFontSource,
  docBlocks: Block[],
) {
  const styleFor = (r: Inline): PdfFontStyle =>
    r.bold
      ? r.italic
        ? "boldItalic"
        : "bold"
      : r.italic
        ? "italic"
        : "regular";
  const fontAssets = new Map<
    PdfFontKey,
    { bytes: Uint8Array; font: ReturnType<typeof fontkit.create> }
  >();
  const customKeys = new Map<string, PdfFontKey>();
  const embeddedFonts = new Map<PdfFontKey, PDFFont>();
  const shards: PdfFontShard[] = [
    "latin",
    "latin-ext",
    "greek",
    "greek-ext",
    "cyrillic",
    "cyrillic-ext",
  ];
  for (const shard of shards) {
    const key = `${family}:regular:${shard}` as PdfFontKey;
    const bytes =
      injectedFontBytes?.[key] ??
      (bundledFontDataUrls[key]
        ? decodeFontDataUrl(bundledFontDataUrls[key]!)
        : undefined);
    if (bytes) fontAssets.set(key, { bytes, font: fontkit.create(bytes) });
  }
  const tripleKey = (family: string, bold: boolean, italic: boolean) =>
    JSON.stringify([family, bold, italic]);
  const requested = new Map<string, { family: string; bold: boolean; italic: boolean }>();
  const collectRequests = (block: Block, bold = false) => {
    for (const run of block.runs) {
      if (!run.fontFamily) continue;
      const familyName = primaryFamily(run.fontFamily);
      const requestBold = !!run.bold || bold || block.kind === "heading";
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
      if (!resolved || resolved.embedding === "restricted") continue;
      const key = `custom:${customKeys.size}` as PdfFontKey;
      const font = fontkit.create(resolved.bytes);
      const embedded = await pdf.embedFont(resolved.bytes, { subset: true });
      fontAssets.set(key, { bytes: resolved.bytes, font });
      customKeys.set(requestKey, key);
      embeddedFonts.set(key, embedded);
    } catch {
      // Keep the existing bundled-font output when a font cannot be loaded.
    }
  }
  const shapeError = () =>
    new Error(
      "PDF export currently supports Latin, Greek, and Cyrillic text. This text needs script shaping or a font glyph the bundled fonts do not provide; export it as DOCX, or choose Typst under PDF engine in the Export menu.",
    );
  const selectShard = (cluster: string): PdfFontShard => {
    if (
      /\p{L}/u.test(cluster) &&
      !/[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]/u.test(cluster)
    )
      throw shapeError();
    const cp = cluster.codePointAt(0)!;
    for (const shard of shards) {
      const entry = fontAssets.get(`${family}:regular:${shard}` as PdfFontKey);
      if (entry && entry.font.characterSet.includes(cp)) return shard;
    }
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
    // A tab is drawn as four spaces: no font has a glyph for it.
    for (const character of Array.from(r.text.replace(/\t/g, "    "))) {
      // A line end inside the text (a code block) is never drawn: wrap() ends the line there. It needs no glyph.
      if (character === "\n") {
        const before = chunks.at(-1);
        if (before) before.text += character;
        else chunks.push({ ...r, text: character, fontFamily: `${family}:regular:latin` as PdfFontKey });
        continue;
      }
      if (
        requestedKey &&
        fontAssets.get(requestedKey)?.font.characterSet.includes(character.codePointAt(0)!)
      ) {
        const previous = chunks.at(-1);
        if (previous?.fontFamily === requestedKey) previous.text += character;
        else chunks.push({ ...r, text: character, fontFamily: requestedKey });
        continue;
      }
      const shard = selectShard(character);
      const key = `${family}:${styleFor(r)}:${shard}` as PdfFontKey;
      const actualKey =
        bundledFontDataUrls[key] || injectedFontBytes?.[key]
          ? key
          : (`${family}:${r.bold ? "bold" : "regular"}:${shard}` as PdfFontKey);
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
      const injected = injectedFontBytes?.[key];
      const bytes =
        injected ??
        (bundledFontDataUrls[key]
          ? decodeFontDataUrl(bundledFontDataUrls[key]!)
          : undefined);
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
  return { segment, shapeError, embeddedFonts, font, embedUsed };
}

export type TypefaceVerdict =
  | { ok: true; family: string }
  | { ok: false; family: string; reason: string };

/** Whether a chosen font can be embedded in the PDF. A failed verdict gives the reason the Export panel shows. */
export function pdfTypefaceVerdict(family: string, resolved: ResolvedFont | null): TypefaceVerdict {
  if (!resolved)
    return {
      ok: false,
      family,
      reason: `${family} is not installed as a single font file (it may be a font collection)`,
    };
  if (resolved.embedding === "restricted")
    return { ok: false, family, reason: `${family}'s licence does not allow embedding` };
  return { ok: true, family };
}

/** Gives every body run without its own font the document font; notes and bibliography keep the bundled fonts. */
export function withDocumentFont(blocks: Block[], family: string): Block[] {
  return blocks.map((block) => ({
    ...block,
    runs: block.runs.map((run) =>
      run.fontFamily || run.lineBreak || !run.text ? run : { ...run, fontFamily: family },
    ),
    ...(block.table
      ? {
          table: {
            ...block.table,
            rows: block.table.rows.map((row) =>
              row.map((cell) => ({ ...cell, blocks: withDocumentFont(cell.blocks, family) })),
            ),
          },
        }
      : {}),
  }));
}
