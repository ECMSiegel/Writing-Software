import {
  AlignmentType,
  ExternalHyperlink,
  EndnoteReferenceRun,
  FootnoteReferenceRun,
  NoBreakHyphen,
  Paragraph,
  ShadingType,
  SoftHyphen,
  Tab,
  TextRun,
} from "docx";
import type { Block, Inline } from "../document";
import type { DocumentSettings } from "../../research/types";
import type { ExportFontSource } from "../fontSource";
import { headingLook, type HeadingStyle } from "../../page/headingLook";
import { imageRun } from "./images";

// A run's font as Word is told it (first family, quotes stripped).
const runFont = (fontFamily?: string) =>
  fontFamily?.split(",")[0].replaceAll("'", "").replaceAll('"', "");

// Fonts applied to runs that a Word file can carry: one per family, the
// regular face, plus the bold, italic and bold italic faces the source found. Preview-only and restricted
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
  type Faces = { regular?: Uint8Array; bold?: Uint8Array; italic?: Uint8Array; boldItalic?: Uint8Array; any?: Uint8Array };
  const byFamily = new Map<string, Faces>();
  for (const { family, bold, italic } of triples.values()) {
    try {
      const got = await source.resolve(family, bold, italic);
      if (!got || (got.embedding !== "installable" && got.embedding !== "editable")) continue;
      if (!isTrueType(got.bytes)) continue;
      const faces = byFamily.get(family) ?? {};
      byFamily.set(family, faces);
      // A face stands in for a style only when the source really found that style; the first face found is kept
      // as the regular face when no regular one exists, as before.
      faces.any ??= got.bytes;
      if (!bold && !italic) faces.regular = got.bytes;
      else if (got.exact) {
        if (bold && italic) faces.boldItalic = got.bytes;
        else if (bold) faces.bold = got.bytes;
        else faces.italic = got.bytes;
      }
    } catch {
      // A font that cannot be found is simply not embedded.
    }
  }
  const buf = (b?: Uint8Array) => b as unknown as Buffer | undefined;
  return [...byFamily].map(([name, f]) => ({
    name,
    data: buf(f.regular ?? f.any)!,
    ...(f.bold ? { bold: buf(f.bold) } : {}),
    ...(f.italic ? { italic: buf(f.italic) } : {}),
    ...(f.boldItalic ? { boldItalic: buf(f.boldItalic) } : {}),
  }));
}

// Colour and highlight as Word takes them: a run colour and cell-style shading behind the run.
const tint = (r: Inline) => ({
  color: r.color?.slice(1),
  shading: r.highlight
    ? { type: ShadingType.CLEAR, color: "auto", fill: r.highlight.slice(1) }
    : undefined,
});

// Text a Word run cannot hold as one plain string: a line end, a tab, a soft hyphen (U+00AD) or a no-break hyphen
// (U+2011). A line end becomes a break, a tab and the two hyphens become their own Word elements.
const SPECIAL = /[\r\n\t\u00AD\u2011]/;
const pieces = (line: string): (string | Tab | SoftHyphen | NoBreakHyphen)[] =>
  line
    .split(/([\t\u00AD\u2011])/)
    .filter((part) => part !== "")
    .map((part) =>
      part === "\t" ? new Tab() : part === "\u00AD" ? new SoftHyphen() : part === "\u2011" ? new NoBreakHyphen() : part,
    );
// One run per line; every line after the first starts with a break. Text without any of those characters is one
// run written exactly as before.
const textRuns = (text: string, props: Record<string, unknown>): TextRun[] =>
  !SPECIAL.test(text)
    ? [new TextRun({ text, ...props })]
    : text.split(/\r\n|\r|\n/).map(
        (line, i) =>
          new TextRun({ ...props, ...(i > 0 ? { break: 1 } : {}), ...(line ? { children: pieces(line) } : {}) }),
      );

export const run = (r: Inline): (TextRun | EndnoteReferenceRun | FootnoteReferenceRun | ExternalHyperlink)[] =>
  r.lineBreak
    ? [new TextRun({ break: 1 })]
    : r.endnote
      ? [new EndnoteReferenceRun(r.endnote)]
      : r.footnote
      ? [new FootnoteReferenceRun(r.footnote)]
      : r.link && /^(https?|mailto):/i.test(r.link)
        ? [
            new ExternalHyperlink({
              link: r.link,
              children: textRuns(r.text, {
                style: "Hyperlink",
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
                subScript: r.subscript,
                ...tint(r),
              }),
            }),
          ]
        : textRuns(r.text, {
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
            subScript: r.subscript,
            ...tint(r),
          });

// One Word paragraph from a block; settings supply the default spacing and indents.
// The APA heading looks, written on the paragraph: level 1 centred, levels 2 and 3 left, level 3 italic; no space
// before them (the model's runs carry the bold). Levels 4 to 6 keep today's look.
const apaHeading = (b: Block, look?: HeadingStyle) => (look === "apa" && b.kind === "heading" && (b.level ?? 1) <= 3 ? Math.max(b.level ?? 1, 1) : 0);

export const createParagraph = (s: DocumentSettings, headings: HeadingStyle = "plain") => (b: Block, inCell: boolean, breakBefore?: boolean) => {
  const apaLevel = apaHeading(b, headings);
  // A typed heading's size is its Word style's: written on the run too, the style could not be changed in Word, and the
  // file opened here again would bring a size of its own.
  const size = b.words === undefined ? undefined : headingLook(b.level ?? 1, headings, s.fontSize).sizePt;
  const runs = b.runs.map((r) => ({ ...r, ...(r.fontSize === size ? { fontSize: undefined } : {}), ...(apaLevel === 3 ? { italic: true } : {}) }));
  // No contents lists a heading in a table cell, or one that prints only a note number or a citation.
  const unlisted = inCell || (b.words?.trim() === "" && b.runs.length > 0);
  return new Paragraph({
      children: b.image
        ? [b.image.href ? new ExternalHyperlink({ link: b.image.href, children: [imageRun(b)] }) : imageRun(b)]
        : runs.flatMap(run),
      pageBreakBefore: b.kind === "pageBreak" || breakBefore,
      keepNext: b.keepNext || undefined,
      numbering: b.list
        ? {
            reference: `personal-word-${b.list.kind}-${b.list.id}`,
            level: b.list.level,
            instance: b.list.id,
          }
        : undefined,
      alignment:
        apaLevel && !b.align
          ? apaLevel === 1 ? AlignmentType.CENTER : AlignmentType.LEFT
          : b.align === "center" || b.image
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
        // Only the headings the export writes itself have no space of their own.
        before: (b.spaceBefore ?? (b.kind === "heading" && b.listed !== false && !apaLevel ? 9 : 0)) * 20,
        after: b.spaceAfter !== undefined ? b.spaceAfter * 20 : 0,
        line: Math.round((b.lineHeight ?? s.lineSpacing) * 240),
      },
      ...(b.style === "caption" ? { style: "Caption" } : {}),
      ...(b.listed === false
        ? { style: "Title" }
        : b.kind !== "heading"
          ? {}
          : unlisted
            ? { style: `TableHeading${Math.min(b.level ?? 1, 6)}` }
            : { heading: `Heading${Math.min(b.level ?? 1, 6)}` as "Heading1" }),
    });
};
