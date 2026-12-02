import {
  AlignmentType,
  ExternalHyperlink,
  EndnoteReferenceRun,
  FootnoteReferenceRun,
  Paragraph,
  ShadingType,
  TextRun,
} from "docx";
import type { Block, Inline } from "../document";
import type { DocumentSettings } from "../../research/types";
import type { ExportFontSource } from "../fontSource";
import { imageRun } from "./images";

// A run's font as Word is told it (first family, quotes stripped).
const runFont = (fontFamily?: string) =>
  fontFamily?.split(",")[0].replaceAll("'", "").replaceAll('"', "");

// Fonts applied to runs that a Word file can carry: one per family, the
// regular face when several styles resolved. Preview-only and restricted
// fonts are not embedded (a Word file is editable), and only TrueType
// outlines are embedded: the first four bytes must be 00 01 00 00 or "true"
// ("OTTO"/CFF and anything else is skipped). Never throws.
const isTrueType = (bytes: Uint8Array) => {
  const ttf =
    bytes[0] === 0x00 && bytes[1] === 0x01 && bytes[2] === 0x00 && bytes[3] === 0x00;
  const tag = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  return ttf || tag === "true";
};
export async function embeddedFonts(
  blocks: Block[],
  notes: { parts: Inline[] }[],
  source: ExportFontSource,
) {
  const triples = new Map<string, { family: string; bold: boolean; italic: boolean }>();
  const visit = (runs: Inline[]) => {
    for (const r of runs) {
      const family = runFont(r.fontFamily)?.trim();
      if (!family || r.lineBreak || r.footnote) continue;
      const bold = !!r.bold,
        italic = !!r.italic;
      triples.set(`${family}\u0000${bold}\u0000${italic}`, { family, bold, italic });
    }
  };
  const walk = (list: Block[]) => {
    for (const b of list) {
      visit(b.runs);
      b.table?.rows.forEach((row) => row.forEach((cell) => walk(cell.blocks)));
    }
  };
  walk(blocks);
  notes.forEach((n) => visit(n.parts));
  const byFamily = new Map<string, { regular: boolean; bytes: Uint8Array }>();
  for (const { family, bold, italic } of triples.values()) {
    try {
      const got = await source.resolve(family, bold, italic);
      if (!got || (got.embedding !== "installable" && got.embedding !== "editable")) continue;
      if (!isTrueType(got.bytes)) continue;
      const regular = !bold && !italic;
      const have = byFamily.get(family);
      if (!have || (regular && !have.regular)) byFamily.set(family, { regular, bytes: got.bytes });
    } catch {
      // A font that cannot be found is simply not embedded.
    }
  }
  return [...byFamily].map(([name, { bytes }]) => ({
    name,
    data: bytes as unknown as Buffer,
  }));
}

// Colour and highlight as Word takes them: a run colour and cell-style shading behind the run.
const tint = (r: Inline) => ({
  color: r.color?.slice(1),
  shading: r.highlight
    ? { type: ShadingType.CLEAR, color: "auto", fill: r.highlight.slice(1) }
    : undefined,
});

export const run = (r: Inline) =>
  r.lineBreak
    ? new TextRun({ break: 1 })
    : r.endnote
      ? new EndnoteReferenceRun(r.endnote)
      : r.footnote
      ? new FootnoteReferenceRun(r.footnote)
      : r.link && /^(https?|mailto):/i.test(r.link)
        ? new ExternalHyperlink({
            link: r.link,
            children: [
              new TextRun({
                text: r.text,
                font: r.fontFamily
                  ?.split(",")[0]
                  .replaceAll("'", "")
                  .replaceAll('"', ""),
                size: r.fontSize ? r.fontSize * 2 : undefined,
                bold: r.bold,
                italics: r.italic,
                underline: r.underline ? {} : undefined,
                strike: r.strike,
                ...tint(r),
              }),
            ],
          })
        : new TextRun({
            text: r.text,
            font: r.fontFamily
              ?.split(",")[0]
              .replaceAll("'", "")
              .replaceAll('"', ""),
            size: r.fontSize ? r.fontSize * 2 : undefined,
            bold: r.bold,
            italics: r.italic,
            underline: r.underline ? {} : undefined,
            strike: r.strike,
            superScript: r.superscript,
            ...tint(r),
          });

// One Word paragraph from a block; settings supply the default spacing and indents.
export const createParagraph = (s: DocumentSettings) => (b: Block, inCell: boolean) =>
    new Paragraph({
      children: b.image ? [imageRun(b)] : b.runs.map(run),
      pageBreakBefore: b.kind === "pageBreak",
      keepNext: b.keepNext || undefined,
      numbering: b.list
        ? {
            reference: `personal-word-${b.list.kind}-${b.list.id}`,
            level: b.list.level,
            instance: b.list.id,
          }
        : undefined,
      alignment:
        b.align === "center" || b.image
          ? AlignmentType.CENTER
          : b.align === "right"
            ? AlignmentType.RIGHT
            : b.align === "justify"
              ? AlignmentType.JUSTIFIED
              : AlignmentType.LEFT,
      indent: {
        left: (b.indentLeft ?? 0) * 20,
        right: (b.indentRight ?? 0) * 20,
        firstLine:
          (b.firstLineIndent ??
            (s.firstLineIndent &&
            !inCell &&
            b.kind === "paragraph" &&
            !b.list
              ? 36
              : 0)) * 20,
      },
      spacing: {
        before:
          b.spaceBefore !== undefined
            ? b.spaceBefore * 20
            : b.kind === "heading"
              ? 180
              : 0,
        after: b.spaceAfter !== undefined ? b.spaceAfter * 20 : 0,
        line: Math.round((b.lineHeight ?? s.lineSpacing) * 240),
      },
      ...(b.kind === "heading"
        ? {
            heading:
              `Heading${Math.min(b.level ?? 1, 6)}` as "Heading1",
          }
        : {}),
    });
