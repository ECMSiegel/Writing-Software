import type { JSONContent } from "@tiptap/react";
import { footnoteText, footnoteParts } from "../../research/citations";
import { citationStyleOf, inlineParts, markKind, noteParts } from "../../research/citationStyle";
import type { ApaFormatted } from "../../research/apa/types";
import type { resolveCitationContext } from "../../research/noteForms";
import type { ResearchData } from "../../research/types";
import type { Block, Inline } from "./index";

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
  const notes: {
    number: number;
    referenceId?: number;
    id: string;
    text: string;
    parts: Inline[];
    sectionId?: string;
  }[] = [];
  const numberById = new Map<string, number>();
  const sectionNumber = new Map<string, number>();
  const apaStyle = citationStyleOf(data) === "apa";
  // Under APA a mark with a source and no text is an in-text citation: it is drawn in the sentence, not numbered.
  const inText = (id: string): Inline[] | undefined => {
    const n = data.footnotes.find((n) => n.id === id);
    if (!n || markKind(n, data) !== "inline") return undefined;
    const parts = inlineParts(id, apa) ?? [];
    // A narrative citation reads "Okafor (2019)" and takes no punctuation swap, so it is plain text.
    const tag = n.narrative === true ? {} : { apaCite: true as const };
    if (!parts.length) return n.narrative === true ? [] : [{ text: "", ...tag }];
    return parts.map((p) => ({ text: p.text, ...(p.italic ? { italic: true } : {}), ...tag }));
  };
  const reference = (node: JSONContent): Inline[] => {
    const id = String(node.attrs?.id ?? "");
    if (apaStyle) {
      const runs = inText(id);
      if (runs) return runs;
    }
    let number = numberById.get(id);
    if (!number) {
      const sectionId = context[id]?.sectionId ?? "";
      number = settings.noteNumbering === "per-section"
        ? (sectionNumber.get(sectionId) ?? 0) + 1
        : numberById.size + 1;
      sectionNumber.set(sectionId, number);
      numberById.set(id, number);
      const referenceId = notes.length + 1;
      const n = data.footnotes.find((n) => n.id === id);
      if (!n)
        throw new Error(
          "A footnote reference has no matching note. Restore the note before exporting.",
        );
      const parts = apaStyle
        ? noteParts(n, data, context[id]?.form, context[id]?.locator, apa)
        : footnoteParts(n, data, context[id]?.form, context[id]?.locator);
      notes.push({
        id,
        number,
        text: apaStyle ? parts.map((p) => p.text).join("") : footnoteText(n, data, context[id]?.form, context[id]?.locator),
        parts: parts.map((p) => ({
          text: p.text,
          italic: p.italic,
        })),
        ...(settings.notes === "end" || settings.noteNumbering === "per-section"
          ? { referenceId }
          : {}),
        ...(settings.noteNumbering === "per-section" ? { sectionId } : {}),
      });
    }
    const referenceId = notes.find((note) => note.id === id)?.referenceId ?? number;
    const marker: Inline & { endnote?: number } = {
      text: String(number),
      superscript: true,
      ...(settings.notes === "end" ? { endnote: referenceId } : { footnote: referenceId }),
    };
    return [marker];
  };
  return { notes, reference };
}

/** Builds manuscript blocks for endnotes when the exporter uses inline note text. */
export function createEndnoteBlocks(
  notes: {
    number: number;
    text: string;
    parts: Inline[];
    sectionId?: string;
  }[],
  sectionTitles: Record<string, string>,
  numbering: "continuous" | "per-section" = "continuous",
): Block[] {
  if (!notes.length) return [];
  const blocks: Block[] = [
    { kind: "pageBreak", runs: [] },
    { kind: "heading", level: 1, runs: [{ text: "Notes" }] },
  ];
  let previousSection: string | undefined;
  for (const note of notes) {
    const sectionId = note.sectionId ?? "";
    if (numbering === "per-section" && sectionId !== previousSection) {
      const title = sectionTitles[sectionId]?.trim();
      if (title) blocks.push({ kind: "heading", level: 2, runs: [{ text: title }] });
      previousSection = sectionId;
    }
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
