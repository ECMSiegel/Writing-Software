import type { JSONContent } from "@tiptap/react";
import { footnoteText, footnoteParts } from "../../research/citations";
import type { resolveCitationContext } from "../../research/noteForms";
import type { ResearchData } from "../../research/types";
import type { Inline } from "./index";

// Numbers footnotes in the order they are first met and collects their text.
export function createFootnotes(
  data: ResearchData,
  context: ReturnType<typeof resolveCitationContext>,
) {
  const notes: { number: number; id: string; text: string; parts: Inline[] }[] =
    [];
  const numberById = new Map<string, number>();
  const reference = (node: JSONContent): Inline[] => {
    const id = String(node.attrs?.id ?? "");
    let number = numberById.get(id);
    if (!number) {
      number = numberById.size + 1;
      numberById.set(id, number);
      const n = data.footnotes.find((n) => n.id === id);
      if (!n)
        throw new Error(
          "A footnote reference has no matching note. Restore the note before exporting.",
        );
      notes.push({
        id,
        number,
        text: footnoteText(n, data, context[id]?.form, context[id]?.locator),
        parts: footnoteParts(n, data, context[id]?.form, context[id]?.locator).map((p) => ({
          text: p.text,
          italic: p.italic,
        })),
      });
    }
    return [{ text: String(number), superscript: true, footnote: number }];
  };
  return { notes, reference };
}
