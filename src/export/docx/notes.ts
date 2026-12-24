import {
  EndnotePosition,
  FootnotePosition,
  NoteNumberRestart,
  NumberFormat,
  Paragraph,
  TextRun,
  type IEndnotePropertiesOptions,
  type IFootnotePropertiesOptions,
} from "docx";
import type { Inline } from "../document";

// A footnote's text may hold blank-line paragraph breaks (the model, Markdown and plain
// text keep them). Split into paragraphs on blank lines; a single newline is a soft wrap
// and becomes a space. Text without any newline is returned untouched, as one paragraph.
export function noteParagraphs(parts: Inline[]): Inline[][] {
  if (!parts.some((p) => /[\r\n]/.test(p.text))) return [parts];
  const paragraphs: Inline[][] = [[]];
  for (const part of parts) {
    const pieces = part.text
      .replace(/\r\n?/g, "\n")
      .split(/(?:[ \t]*\n){2,}[ \t]*/);
    pieces.forEach((piece, i) => {
      if (i > 0) paragraphs.push([]);
      const current = paragraphs.at(-1)!;
      let text = piece.replace(/[ \t]*\n[ \t]*/g, " ");
      if (!current.length) text = text.trimStart();
      if (text) current.push({ ...part, text });
    });
  }
  const kept = paragraphs.filter((p) => p.some((r) => r.text.trim()));
  return kept.length ? kept : [[]];
}

// Second and later paragraphs of a note: 12 pt (240 twips) first-line indent, the measure the PDF uses.
const LATER_PARAGRAPH_INDENT = 240;

// Footnote and endnote bodies for Word, keyed by the reference id used in each marker.
export const noteBodies = (notes: { number: number; referenceId?: number; parts: Inline[] }[]) =>
  Object.fromEntries(
    notes.map((n) => [
      n.referenceId ?? n.number,
      {
        children: noteParagraphs(n.parts).map(
          (para, i) =>
            new Paragraph({
              spacing: { line: 240 },
              ...(i > 0 ? { indent: { firstLine: LATER_PARAGRAPH_INDENT } } : {}),
              children: para.map(
                (p) =>
                  new TextRun({ text: p.text, italics: p.italic, size: 20 }),
              ),
            }),
        ),
      },
    ]),
  );

export function footnoteProperties(numbering: "continuous" | "per-section"): IFootnotePropertiesOptions | undefined {
  if (numbering === "continuous") return undefined;
  return {
    position: FootnotePosition.PAGE_BOTTOM,
    restart: NoteNumberRestart.EACH_SECTION,
  };
}

export function endnoteProperties(numbering: "continuous" | "per-section"): IEndnotePropertiesOptions {
  return {
    position: EndnotePosition.DOCUMENT_END,
    // Word's own default for endnotes is lower-case roman (i, ii, iii).
    numberFormat: { type: NumberFormat.DECIMAL },
    restart: numbering === "per-section"
      ? NoteNumberRestart.EACH_SECTION
      : NoteNumberRestart.CONTINUOUS,
  };
}
