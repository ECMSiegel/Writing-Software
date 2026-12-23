import { useState, type MutableRefObject } from "react";
import type { Editor } from "@tiptap/react";
import type { Transaction } from "@tiptap/pm/state";
import { entry, now, textOf, type Entry, type Project } from "../model";
import { turnScissors } from "../research/snipMotion";

/**
 * Fragments (W5): cut a selection out of a section into Fragments, append one to a section,
 * or insert one at the caret. Moved out of App.tsx unchanged.
 */
export function useFragmentActions({
  mutate, current, editorFor, openEntry, active, mode, setNotice, pointerInput,
}: {
  mutate: (
    change: (p: Project) => Project,
    edit?: { entryId: string; transaction: Transaction },
    undo?: { label?: string; undo?: boolean; restore?: boolean; discrete?: boolean; group?: string },
  ) => void;
  current: MutableRefObject<Project | null>;
  editorFor: (entryId: string) => Editor | null;
  openEntry: (id: string) => void;
  active: string;
  mode: "write" | "read";
  setNotice: (text: string) => void;
  pointerInput: MutableRefObject<boolean>;
}) {
  // The fragment the last pointer click on the scissors made; its sidebar row slides in once.
  const [newFragmentId, setNewFragmentId] = useState<string>();
  const extract = (editor: Editor) => {
    const p = current.current;
    // Only the editor that shows the active entry may write it.
    if (editorFor(active) !== editor) return;
    const source = p?.entries.find((e) => e.id === active);
    const { from, to, empty } = editor.state.selection;
    if (!p || !source || source.kind !== "section" || empty) return;
    const content = editor.state.doc.cut(from, to).toJSON();
    const selected = editor.state.doc.textBetween(from, to, "\n");
    const fragment: Entry = {
      ...entry(
        "fragment",
        selected.trim().split(/\s+/).slice(0, 7).join(" ") ||
          "Untitled fragment",
      ),
      content,
      text: selected,
      origin: {
        sectionId: source.id,
        sectionTitle: source.title,
        from,
        to,
        context: source.text.slice(0, 160),
        removedAt: now(),
      },
    };
    let extractionTransaction: Transaction | undefined;
    const extracted = editor
      .chain()
      .setMeta("preventUpdate", true)
      .deleteRange({ from, to })
      .command(({ tr }) => { extractionTransaction = tr; return true; })
      .run();
    if (!extracted || !extractionTransaction) return;
    mutate((p) => ({
      ...p,
      entries: [
        ...p.entries.map((e) =>
          e.id === source.id
            ? {
                ...e,
                content: editor.getJSON(),
                text: editor.getText(),
                updatedAt: now(),
              }
            : e,
        ),
        fragment,
      ],
    }), { entryId: source.id, transaction: extractionTransaction }, { label: "Keep as fragment", undo: true, discrete: true });
    setNotice(
      "Selection kept in Fragments. Its original section and position are remembered.",
    );
    // A pointer click shows where the snip went; the shortcut stays still.
    if (pointerInput.current) {
      const button = document.activeElement?.closest(".extract") ?? document.querySelector(".extract");
      turnScissors(button?.querySelector("svg") ?? null);
      setNewFragmentId(fragment.id);
    }
  };
  const appendFragment = (fragment: Entry, target: string, open = true) => {
    const editor = mode === "write" ? editorFor(target) : null;
    if (editor) {
      // The open editor (either pane) owns this section's content; append
      // through it so its next save cannot overwrite the appended text.
      editor.commands.insertContentAt(
        editor.state.doc.content.size,
        fragment.content.content ?? [],
      );
      mutate((p) => ({
        ...p,
        entries: p.entries.map((e) =>
          e.id === fragment.id
            ? {
                ...e,
                uses: [
                  ...(e.uses ?? []),
                  { projectId: p.id, sectionId: target, date: now() },
                ],
              }
            : e,
        ),
      }));
      if (open) openEntry(target);
      setNotice("Fragment appended to the section. The original remains in Fragments.");
      return;
    }
    mutate((p) => ({
      ...p,
      entries: p.entries.map((e) => {
        if (e.id === fragment.id)
          return {
            ...e,
            uses: [
              ...(e.uses ?? []),
              { projectId: p.id, sectionId: target, date: now() },
            ],
          };
        if (e.id !== target) return e;
        const content = {
          type: "doc",
          content: [
            ...(e.content.content ?? []),
            ...(fragment.content.content ?? []),
          ],
        };
        return { ...e, content, text: textOf(content), updatedAt: now() };
      }),
    }));
    if (open) openEntry(target);
    setNotice("Fragment appended to the section. The original remains in Fragments.");
  };
  const insertFragment = (fragment: Entry) => {
    const editor = editorFor(active);
    const section = current.current?.entries.find((e) => e.id === active);
    if (!editor || !section || section.kind !== "section") {
      setNotice("Open a section and place the cursor to insert a fragment.");
      return;
    }
    editor
      .chain()
      .focus()
      .insertContent(fragment.content.content ?? [])
      .run();
    mutate((p) => ({
      ...p,
      entries: p.entries.map((e) =>
        e.id === fragment.id
          ? {
              ...e,
              uses: [
                ...(e.uses ?? []),
                { projectId: p.id, sectionId: section.id, date: now() },
              ],
            }
          : e,
      ),
    }));
    setNotice("Fragment inserted. The original remains in Fragments.");
  };
  return { newFragmentId, extract, appendFragment, insertFragment };
}
