// The document as plain data for the Typst engine (PLAN-TY D8). The template reads these names, so a
// rename is a new `version`. Lengths are points, numbers are numbers, strings are text. Never `undefined`.
import type { PageNumberPosition } from "../../research/types";

export type TypstAlign = "left" | "center" | "right" | "justify";
export type TypstLang = "en" | "he" | "ar" | "el" | "ru";

export type TypstRun = {
  text?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  sup?: boolean;
  sub?: boolean;
  size?: number;
  color?: string;
  highlight?: string;
  font?: string;
  tab?: true;
  br?: true;
  /** 1-based index into `notes`; only on the first reference to a note. */
  note?: number;
};

export type TypstText = {
  kind: "paragraph" | "heading" | "code";
  level?: number;
  outlined?: boolean;
  /** Outlined headings only: the words the contents shows. */
  plain?: string;
  runs: TypstRun[];
  /** Code blocks only: the raw text, tabs and line ends kept. */
  text?: string;
  align?: TypstAlign;
  lang: TypstLang;
  dir: "ltr" | "rtl";
  indentLeft: number;
  indentRight: number;
  firstLine: number;
  spaceBefore: number;
  spaceAfter: number;
  lineSpacing: number;
  marker?: string;
  keepNext?: boolean;
};

export type TypstCell = { header: boolean; colspan: number; rowspan: number; blocks: TypstBlock[] };

export type TypstBlock =
  | TypstText
  | { kind: "pageBreak" }
  | { kind: "image"; index: number; format: "png" | "jpg"; width: number; height: number; keepNext: boolean }
  | { kind: "table"; columns: number; colWidths?: number[]; headerRows: number; rows: TypstCell[][] }
  | { kind: "contents" }
  | { kind: "bodyStart" };

export type TypstNote = { number: number; paragraphs: TypstRun[][] };

export type TypstData = {
  version: 1;
  meta: { title: string };
  settings: {
    paper: { width: number; height: number };
    margins: { top: number; right: number; bottom: number; left: number };
    fontSize: number;
    lineSpacing: number;
    hyphenate: boolean;
    font: { body: string; mono: string };
    numbers: {
      show: boolean;
      position: PageNumberPosition;
      headerText: string;
      footerText: string;
      style: "n" | "n-of-total";
      firstDifferent: boolean;
      /** Where the header words go at the top: `alone` without the number, which is at the foot or off. */
      band: { alone: boolean; side: "left" | "center" | "right" };
    };
    endnotes: boolean;
  };
  layout: { id: string; titlePageFirst: boolean; bibliographyTitle: string };
  blocks: TypstBlock[];
  notes: TypstNote[];
  bibliography: { title: string; entries: { heading: boolean; runs: TypstRun[] }[] } | null;
};

/** What the data module needs to know about fonts (card TY-5 fills it in; TY-2 only reads it). */
export type FontPlan = {
  body: string;
  mono: string;
  /** The family a run asked for, or null when the engine cannot use it. */
  runFamily(requested: string): string | null;
};
