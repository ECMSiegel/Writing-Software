import { useEffect } from "react";
import type { Editor } from "@tiptap/react";
import type { CitationPart } from "../research/citations";
import { drawCitationMark } from "./citationMark";

// Writes each footnote marker's number, label and role into the editor's DOM, and again after every transaction.
// Parts AP and CH edit this file.
export function useFootnoteNumbers(
  editor: Editor | null,
  footnoteNumbers: Record<string, number> | undefined,
  restartPerSection: boolean,
  inlineCitations?: Record<string, CitationPart[]>,
): void {
  useEffect(() => {
    if (!editor) return;
    // One space is drawn before an in-text citation unless the text before it already ends in a space or "(". The
    // empty parts of a joined cluster draw nothing, so they get none.
    const spaceBefore = (el: HTMLElement, parts: CitationPart[]) => {
      if (!parts.length) return false;
      const pos = editor.view.posAtDOM(el, 0);
      const before = pos > 0 ? editor.state.doc.textBetween(pos - 1, pos) : "";
      return before !== "" && !/\s|\(/.test(before);
    };
    const numberReferences = () => {
      const seen = new Map<string, number>();
      editor.view.dom
        .querySelectorAll<HTMLElement>("[data-footnote-id]")
        .forEach((el) => {
          const id = el.dataset.footnoteId ?? "";
          // APA in-text citations are drawn as the citation and take no number.
          const parts = inlineCitations?.[id];
          if (parts) return drawCitationMark(el, parts, undefined, spaceBefore(el, parts));
          if (!seen.has(id)) seen.set(id, seen.size + 1);
          // Per-section numbering: this editor holds one section, so its own order restarts at 1.
          const number =
            (restartPerSection ? undefined : footnoteNumbers?.[id]) ?? seen.get(id)!;
          drawCitationMark(el, undefined, number);
        });
    };
    numberReferences();
    editor.on("transaction", numberReferences);
    return () => {
      editor.off("transaction", numberReferences);
    };
  }, [editor, footnoteNumbers, restartPerSection, inlineCitations]);
}
