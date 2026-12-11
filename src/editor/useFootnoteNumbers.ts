import { useEffect } from "react";
import type { Editor } from "@tiptap/react";

// Writes each footnote marker's number, label and role into the editor's DOM, and again after every transaction.
// Parts AP and CH edit this file.
export function useFootnoteNumbers(
  editor: Editor | null,
  footnoteNumbers: Record<string, number> | undefined,
  restartPerSection: boolean,
): void {
  useEffect(() => {
    if (!editor) return;
    const numberReferences = () => {
      const seen = new Map<string, number>();
      editor.view.dom
        .querySelectorAll<HTMLElement>("[data-footnote-id]")
        .forEach((el) => {
          const id = el.dataset.footnoteId ?? "";
          if (!seen.has(id)) seen.set(id, seen.size + 1);
          // Per-section numbering: this editor holds one section, so its own order restarts at 1.
          const number =
            (restartPerSection ? undefined : footnoteNumbers?.[id]) ?? seen.get(id)!;
          // Runs on every transaction: write only what changed (RP-16: rewriting
          // every marker cost about 24 ms per keystroke with 130 notes).
          const label = `Edit footnote ${number}`;
          if (el.textContent !== String(number)) el.textContent = String(number);
          if (el.getAttribute("aria-label") !== label) el.setAttribute("aria-label", label);
          if (el.getAttribute("role") !== "button") el.setAttribute("role", "button");
        });
    };
    numberReferences();
    editor.on("transaction", numberReferences);
    return () => {
      editor.off("transaction", numberReferences);
    };
  }, [editor, footnoteNumbers, restartPerSection]);
}
