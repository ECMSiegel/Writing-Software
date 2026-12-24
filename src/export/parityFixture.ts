import { newProject } from "../model";
import { defaultDocumentSettings, type DocumentSettings } from "../research/types";
import type { ExportProject, HeaderBand } from "./document";

/** One small project that shows everything a page can print, and what every export must print of it (X1 to X5). */
export type ParityCase = "blank" | "screenplay" | "chicago";
/** The two section names in the sidebar: no export prints them. */
export const PARITY_SIDEBAR_NAMES = ["Zebra notes", "Quokka draft"] as const;
export const PARITY_TITLE = "Parity Project";

// Fixed ids and dates: the same project every time (a golden file is written from it).
const DATE = "2026-01-01T00:00:00.000Z";
const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const text = (value: string, ...marks: string[]) => ({ type: "text", text: value, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const para = (...content: object[]) => ({ type: "paragraph", content });
const heading = (level: number, ...content: object[]) => ({ type: "heading", attrs: { level }, content });

export function parityProject(which: ParityCase, over: Partial<DocumentSettings> = {}): ExportProject {
  const project = newProject(PARITY_TITLE);
  // Every section's body; on Chicago the first one is the title page.
  const bodies = [
    [{ ...para(text("A centred first page")), attrs: { textAlign: "center" } }],
    [
      heading(1, text("Chapter One")),
      para(text("Water is H"), text("2", "subscript"), text("O and x"), text("2", "superscript"), text(".")),
      heading(2, text("Part "), text("A", "bold")),
      heading(3, text("Detail", "italic", "underline")),
      para(text("The last line."), { type: "footnoteReference", attrs: { id: "note" } }),
    ],
  ];
  const entries = bodies.map((content, i) => ({
    ...project.entries[0],
    id: uuid(i + 1),
    title: PARITY_SIDEBAR_NAMES[i],
    updatedAt: DATE,
    content: { type: "doc", content },
  }));
  return {
    ...project,
    id: uuid(0),
    createdAt: DATE,
    updatedAt: DATE,
    templateId: which,
    entries,
    order: entries.map((e) => e.id),
    research: {
      sources: [{ id: "book", kind: "book", title: "A Book", authors: ["Jane Smith"], publisher: "Press", year: "2026" }],
      notes: [],
      footnotes: [{ id: "note", text: "", sourceId: "book", locator: "4" }],
    },
    documentSettings: {
      ...defaultDocumentSettings,
      notes: "end",
      toc: true,
      pageHeaderText: "Siegel",
      pageNumberPosition: "bottom-right",
      ...over,
    },
  };
}

export type ParityFacts = {
  titleLine: boolean;
  /** The typed headings (not the project-name line). `sizePt` null is the body's size; bold, italic and underline
   *  mean the whole heading; `listed` means the contents names it. */
  headings: { level: 1 | 2 | 3; text: string; sizePt: number | null; bold: boolean; italic: boolean; underline: boolean; listed: boolean }[];
  /** The writer's own raised and lowered words (note numbers left out). */
  raised: { text: string; script: "sup" | "sub" }[];
  /** With the notes gathered at the end. Word's own endnotes print after the list, so there the last two change places. */
  contents: { level: 1 | 2; text: string }[];
  headerBand: HeaderBand;
};

const PLAIN: ParityFacts = {
  titleLine: false,
  headings: [
    { level: 1, text: "Chapter One", sizePt: 20, bold: false, italic: false, underline: false, listed: true },
    { level: 2, text: "Part A", sizePt: 16, bold: false, italic: false, underline: false, listed: true },
    { level: 3, text: "Detail", sizePt: 14, bold: false, italic: true, underline: true, listed: false },
  ],
  raised: [{ text: "2", script: "sub" }, { text: "2", script: "sup" }],
  contents: [
    { level: 1, text: "Chapter One" },
    { level: 2, text: "Part A" },
    { level: 1, text: "Notes" },
    { level: 1, text: "Bibliography" },
  ],
  headerBand: { text: "Siegel", alone: true, side: "left" },
};
/** Written by hand from the card, never computed. */
export const parityFacts: Record<ParityCase, ParityFacts> = {
  blank: PLAIN,
  screenplay: { ...PLAIN, titleLine: true },
  chicago: {
    ...PLAIN,
    headings: [
      { level: 1, text: "Chapter One", sizePt: null, bold: true, italic: false, underline: false, listed: true },
      { level: 2, text: "Part A", sizePt: null, bold: true, italic: false, underline: false, listed: true },
      { level: 3, text: "Detail", sizePt: null, bold: true, italic: true, underline: true, listed: false },
    ],
  },
};
