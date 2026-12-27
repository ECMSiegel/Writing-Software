import { useState, type MutableRefObject } from "react";
import type { Editor } from "@tiptap/react";
import { closeHistory } from "@tiptap/pm/history";
import type { Transaction } from "@tiptap/pm/state";
import { tooDeep } from "../editor/live/paste";
import { composeHeld, heldRepair, releaseHeld } from "../editor/mountRepair";
import { rideWith } from "../editor/projectRider";
import { entry, now, textOf, type Entry, type Project } from "../model";
import { commentsForExtraction, withAppended } from "../organization/commentTransfer";
import { withOwnNotes } from "../organization/duplicate";
import { savablePiece } from "../organization/savablePiece";
import { withRowShown } from "../organization/sidebarRows";
import { notesRider } from "../research/pastedNotes";
import { turnScissors } from "../research/snipMotion";
import type { Footnote } from "../research/types";
import { editsHeld, noteRefusedEdit } from "./saveGate";
import type { Mutate } from "./useProjectMutation";
import { wholeText } from "../wholeText";

/** A line the cut left empty goes too, and a list item or quote that held nothing else. A table cell keeps its line. */
function dropEmptied(tr: Transaction, from: number): void {
  const $at = tr.doc.resolve(from);
  if (!$at.parent.isTextblock || $at.parent.content.size) return;
  let depth = $at.depth;
  while (depth > 1 && $at.node(depth - 1).childCount === 1 && !$at.node(depth - 1).type.spec.tableRole) depth--;
  const holder = $at.node(depth - 1), index = $at.index(depth - 1);
  if (holder.childCount > 1 && holder.canReplace(index, index + 1)) tr.delete($at.before(depth), $at.after(depth));
}

/**
 * The editor's side of Move to Fragments: from..to leaves the page, in one event of its own history. Answers with the
 * change, if it was made.
 */
export function cutForFragment(editor: Editor, from: number, to: number): Transaction | undefined {
  let cut: Transaction | undefined;
  let added: Transaction[] = [];
  const heard = (e: { appendedTransactions: Transaction[] }) => { added = e.appendedTransactions; };
  editor.on("transaction", heard);
  const done = editor
    .chain()
    .setMeta("preventUpdate", true)
    // Letters typed just before stay a step of their own.
    .command(({ tr }) => { closeHistory(tr); return true; })
    .deleteRange({ from, to })
    .command(({ tr }) => { dropEmptied(tr, from); cut = tr; return true; })
    .run();
  editor.off("transaction", heard);
  // A cut into a table is followed by its repair: without it the comments beside the cut let go.
  return done && cut ? withAppended(cut, added, editor.state.doc) : undefined;
}

/** The project with one more place the fragment was used, and the records of the notes that stand there now. */
const used = (p: Project, fragmentId: string, sectionId: string, notes: Footnote[]): Project => notesRider(sectionId, notes).amend({
  ...p,
  entries: p.entries.map((e) => e.id === fragmentId
    ? { ...e, uses: [...(e.uses ?? []), { projectId: p.id, sectionId, date: now() }] }
    : e),
}, (pos) => pos);

/**
 * Fragments: cut a selection out of a section into Fragments, append one to a section,
 * or insert one at the caret.
 */
export function useFragmentActions({
  mutate, current, editorFor, active, setNotice, notifyUndo, pointerInput,
}: {
  mutate: Mutate;
  current: MutableRefObject<Project | null>;
  editorFor: (entryId: string) => Editor | null;
  active: string;
  setNotice: (text: string) => void;
  notifyUndo: (text: string, stepId: number | null) => void;
  pointerInput: MutableRefObject<boolean>;
}) {
  // The fragment the last pointer click on Move to Fragments made; its sidebar row slides in once.
  const [newFragmentId, setNewFragmentId] = useState<string>();
  const extract = (editor: Editor) => {
    const p = current.current;
    // Only the editor that shows the active entry may write it.
    if (editorFor(active) !== editor) return;
    const source = p?.entries.find((e) => e.id === active);
    const { from, to, empty } = editor.state.selection;
    if (!p || !source || source.kind !== "section" || empty) return;
    // While edits are held the project takes no change: the page must not lose words the project keeps.
    if (editsHeld()) return noteRefusedEdit();
    const page = editor.state.doc;
    // Made fit to be saved before anything is cut: an unfit piece would stop the whole project from saving.
    const piece = savablePiece(page.cut(from, to));
    if (!piece) return setNotice("Nothing was moved: this selection cannot be saved as a fragment.");
    const content = piece.doc.toJSON();
    const selected = page.textBetween(from, to, "\n");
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
        context: wholeText(source.text.slice(0, 160)),
        removedAt: now(),
      },
    };
    // Scroll through sections: what the editor mended on load is saved first, as with a first letter. Else the cut would
    // not start at the saved words, and the comments of the section would let go. The step below starts from before it
    // (`from`): its Undo gives back the very words that were saved, which the steps before it need.
    const repair = heldRepair(editor);
    if (repair) {
      mutate((p) => ({ ...p, entries: p.entries.map((e) => (e.id === source.id ? { ...e, content: page.toJSON(), text: editor.getText() } : e)) }),
        { entryId: source.id, transaction: composeHeld([], repair, page) }, { undo: false });
      releaseHeld(editor);
    }
    const cut = cutForFragment(editor, from, to);
    if (!cut) return;
    const step = mutate((p) => ({
      ...withRowShown(p, "fragments"),
      // Comments on the words go with them, in this same step: one Undo brings back words and comments.
      ...(p.annotations && { annotations: commentsForExtraction(p.annotations, source.id, page, from, to, fragment, piece.doc, piece.mapping) }),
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
    }), { entryId: source.id, transaction: cut },
      { label: "Move to Fragments", undo: true, discrete: true, from: p, place: { entryId: source.id, from, to, caret: editor.state.selection.from } });
    notifyUndo("Moved to Fragments.", step);
    // A pointer click shows where the snip went; the shortcut stays still.
    if (pointerInput.current) {
      const button = document.querySelector('[data-toolbar-button="fragments"]');
      turnScissors(button?.querySelector("svg") ?? null);
      setNewFragmentId(fragment.id);
    }
  };
  /** What goes into the section: each copy has notes of its own, so what is done to one never reaches another. */
  const copyOf = (fragment: Entry) => {
    const { content, notes } = withOwnNotes(fragment.content, current.current?.research?.footnotes ?? []);
    return { blocks: content.content ?? [], notes };
  };
  // Into an open editor the use rides on the insert (K6.9): one step of undo, and none if the page takes nothing.
  const appendFragment = (fragment: Entry, target: string) => {
    // Neither the page nor the project takes it while edits are held.
    if (editsHeld()) return noteRefusedEdit();
    const editor = editorFor(target);
    const { blocks, notes } = copyOf(fragment);
    if (editor) {
      // The open editor (either pane) owns this section's content; append
      // through it so its next save cannot overwrite the appended text.
      editor
        .chain()
        .insertContentAt(
          editor.state.doc.content.size,
          blocks,
        )
        .command(({ tr }) => {
          rideWith(tr, { label: "Append fragment", amend: (p) => used(p, fragment.id, target, notes) });
          return true;
        })
        .run();
    } else
      mutate((p) => used({
        ...p,
        entries: p.entries.map((e) => {
          if (e.id !== target) return e;
          const content = {
            type: "doc",
            content: [
              ...(e.content.content ?? []),
              ...blocks,
            ],
          };
          return { ...e, content, text: textOf(content), updatedAt: now() };
        }),
      }, fragment.id, target, notes), undefined, { label: "Append fragment", undo: true, discrete: true });
    setNotice("Fragment appended to the section. The original remains in Fragments.");
  };
  const insertFragment = (fragment: Entry) => {
    if (editsHeld()) return noteRefusedEdit();
    const editor = editorFor(active);
    const section = current.current?.entries.find((e) => e.id === active);
    if (!editor || !section || section.kind !== "section") {
      setNotice("Open a section and place the cursor to insert a fragment.");
      return;
    }
    const { blocks, notes } = copyOf(fragment);
    let refused = false;
    editor
      .chain()
      .focus()
      .insertContent(blocks)
      .command(({ tr }) => {
        // A chain dispatches whatever its commands answer: a refused insert has to say so on the change itself.
        if ((refused = tooDeep(tr, setNotice))) tr.setMeta("preventDispatch", true);
        else rideWith(tr, { label: "Insert fragment", amend: (p) => used(p, fragment.id, section.id, notes) });
        return true;
      })
      .run();
    if (!refused) setNotice("Fragment inserted. The original remains in Fragments.");
  };
  return { newFragmentId, extract, appendFragment, insertFragment };
}
