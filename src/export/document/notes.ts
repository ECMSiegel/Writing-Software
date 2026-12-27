import type { JSONContent } from "@tiptap/react";
import { footnoteText, footnoteParts } from "../../research/citations";
import { citationStyleOf, inlineParts, markKind, noteParts } from "../../research/citationStyle";
import type { ApaFormatted } from "../../research/apa/types";
import type { resolveCitationContext } from "../../research/noteForms";
import type { ResearchData } from "../../research/types";
import type { Block, Inline } from "./index";

// Under APA a mark with a source and no text is an in-text citation: it is drawn in the sentence, not numbered.
export function inText(id: string, data: ResearchData, apa?: ApaFormatted): Inline[] | undefined {
  const n = data.footnotes.find((n) => n.id === id);
  if (!n || markKind(n, data) !== "inline") return undefined;
  const parts = inlineParts(id, apa) ?? [];
  // A narrative citation reads "Okafor (2019)" and takes no punctuation swap, so it is plain text.
  const tag = n.narrative === true ? {} : { apaCite: true as const };
  if (!parts.length) return n.narrative === true ? [] : [{ text: "", ...tag }];
  return parts.map((p) => ({ text: p.text, ...(p.italic ? { italic: true } : {}), ...tag }));
}

// Numbers footnotes in the order they are first met and collects their text.
export function createFootnotes(
  data: ResearchData,
  context: ReturnType<typeof resolveCitationContext>,
  settings: {
    notes?: "foot" | "end";
    noteNumbering?: "continuous" | "per-section";
  } = {},
  apa?: ApaFormatted,
) {
  type Note = {
    number: number;
    referenceId?: number;
    id: string;
    text: string;
    parts: Inline[];
    sectionId?: string;
  };
  const notes: Note[] = [];
  // By section too when numbering restarts there: a note that stands in two sections is a note of each.
  const placed = new Map<string, Note>();
  let section: string | undefined;
  const sectionNumber = new Map<string, number>();
  const apaStyle = citationStyleOf(data) === "apa";
  const reference = (node: JSONContent): Inline[] => {
    const id = String(node.attrs?.id ?? "");
    if (apaStyle) {
      const runs = inText(id, data, apa);
      if (runs) return runs;
    }
    const sectionId = section ?? context[id]?.sectionId ?? "";
    const key = settings.noteNumbering === "per-section" ? `${sectionId} ${id}` : id;
    let note = placed.get(key);
    if (!note) {
      const number = settings.noteNumbering === "per-section"
        ? (sectionNumber.get(sectionId) ?? 0) + 1
        : placed.size + 1;
      sectionNumber.set(sectionId, number);
      const referenceId = notes.length + 1;
      const n = data.footnotes.find((n) => n.id === id)!; // refuseLostMarks has looked
      // "Ibid." holds only right after the note it was worked out from. A note printed again in another section
      // changes what stands before it, there and after it: such a note is given in full.
      const own = context[id];
      const holds = own?.form !== "ibid" || (own.sectionId === sectionId && context[notes.at(-1)?.id ?? ""]?.number === own.number - 1);
      const form = holds ? own?.form : "full";
      const locator = holds ? own?.locator : n.locator ?? "";
      const parts = apaStyle
        ? noteParts(n, data, form, locator, apa)
        : footnoteParts(n, data, form, locator);
      note = {
        id,
        number,
        text: apaStyle ? parts.map((p) => p.text).join("") : footnoteText(n, data, form, locator),
        parts: parts.map((p) => ({
          text: p.text,
          italic: p.italic,
        })),
        ...(settings.notes === "end" || settings.noteNumbering === "per-section"
          ? { referenceId }
          : {}),
        ...(settings.noteNumbering === "per-section" ? { sectionId } : {}),
      };
      notes.push(note);
      placed.set(key, note);
    }
    const referenceId = note.referenceId ?? note.number;
    const marker: Inline = {
      text: String(note.number),
      superscript: true,
      ...(settings.notes === "end" ? { endnote: referenceId } : { footnote: referenceId }),
    };
    return [marker];
  };
  return { notes, reference, startSection: (id: string) => { section = id; } };
}

/** Builds manuscript blocks for endnotes when the exporter uses inline note text. */
export function createEndnoteBlocks(notes: { number: number; parts: Inline[] }[]): Block[] {
  if (!notes.length) return [];
  const blocks: Block[] = [
    { kind: "pageBreak", runs: [] },
    { kind: "heading", level: 1, runs: [{ text: "Notes", bold: true }] },
  ];
  for (const note of notes) {
    blocks.push({
      kind: "paragraph",
      firstLineIndent: 0,
      runs: [
        { text: String(note.number), superscript: true },
        { text: ". " },
        ...note.parts,
      ],
    });
  }
  return blocks;
}
