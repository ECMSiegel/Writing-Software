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
import { noteParagraphs } from "../pdf/notes";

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

export const endnoteProperties: IEndnotePropertiesOptions = {
  position: EndnotePosition.DOCUMENT_END,
  // Word's own default for endnotes is lower-case roman (i, ii, iii).
  numberFormat: { type: NumberFormat.DECIMAL },
  restart: NoteNumberRestart.CONTINUOUS,
};
