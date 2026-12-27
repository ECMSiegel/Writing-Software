import { useEffect, useRef } from "react";
import { EditorState, Plugin, type Transaction } from "@tiptap/pm/state";
import { EditorContent, Extension, useEditor, type Editor, type JSONContent } from "@tiptap/react";
import { getAction } from "../actions/registry";
import { postNotice } from "../components/noticeQueue";
import { documentExtensions } from "../editor/extensions";
import { editTooDeep, tooDeep } from "../editor/live/paste";
import { emptyReport, pasteNotice } from "../editor/pasteReport";
import type { Project } from "../model";
import { copySerializer, isBlank, withoutLostMarks, withoutOthersNotes } from "../research/pastedNotes";
import { getShortcutOverrides, resolveChord } from "../shortcuts/store";
import { withAppended } from "./commentTransfer";

/**
 * As in a section (editor/live/paste.ts): a paste that would leave the fragment too deep to save is refused, and a mark
 * whose note is not in this project does not come along.
 */
const fragmentPaste = (project: () => Pick<Project, "id" | "research">) => Extension.create({
  name: "fragmentPaste",
  // Before the tables' own paste, which would empty the selected cells for a paste with nothing in it.
  priority: 1100,
  addProseMirrorPlugins() {
    // From the event until the microtask after it: a paste of table cells carries no mark of its own.
    let pasting = false;
    return [new Plugin({
      filterTransaction: (tr) => !tr.docChanged || !(pasting ? tooDeep : editTooDeep)(tr, (text) => postNotice({ text, first: true }), "a fragment"),
      props: {
        clipboardSerializer: copySerializer(this.editor.schema, project),
        transformPastedHTML: (html) => withoutOthersNotes(html, project()),
        transformPasted(slice, view) {
          if (view.dragging) return slice;
          const kept = withoutLostMarks(slice, project().research);
          if (kept.lost) postNotice({ text: pasteNotice({ ...emptyReport(), footnotes: kept.lost }, !!kept.slice.size)! });
          return kept.slice;
        },
        /** Nothing of it can stand in the text: the selected words stay. What a lost mark left out is said above. */
        handlePaste(_, event, slice) {
          const html = event.clipboardData?.getData("text/html") ?? "";
          const pictures = html.match(/<img\b/gi)?.length ?? 0;
          if (!html || (slice.size && !(pictures && isBlank(slice)))) return false;
          if (pictures) postNotice({ text: pasteNotice({ ...emptyReport(), pictures }, false)! });
          return true;
        },
        handleDOMEvents: {
          paste() {
            pasting = true;
            queueMicrotask(() => { pasting = false; });
            return false;
          },
        },
      },
    })];
  },
});

export function FragmentEditor({
  title,
  content,
  project,
  onEdit,
}: {
  title: string;
  content: JSONContent;
  /** Which notes a pasted mark can have. */
  project: Pick<Project, "id" | "research">;
  /** `change` is the edit as made: comments are carried through it. */
  onEdit?: (content: JSONContent, text: string, change?: Transaction) => void;
}) {
  const onEditRef = useRef(onEdit);
  onEditRef.current = onEdit;
  const projectRef = useRef(project);
  projectRef.current = project;
  const writable = !!onEdit;
  const synced = useRef(JSON.stringify(content));
  const editor: Editor | null = useEditor({
    extensions: [...documentExtensions(), fragmentPaste(() => projectRef.current)],
    content,
    editable: writable,
    editorProps: {
      // The writer's own Strikethrough key: the library's is off (editor/extensions.ts), and no other editor action runs in here.
      handleKeyDown: (_, event): boolean => {
        const own = getShortcutOverrides();
        const id = resolveChord(event, own);
        // A key given to a command of the whole app is no longer the library's, as in a section.
        if (id && own[id] && getAction(id)?.where === "app") return true;
        return id === "strikethrough" && !!editor?.commands.toggleStrike();
      },
      attributes: {
        class: "fragment-text",
        "aria-label": "Fragment text: " + title,
        spellcheck: "true",
      },
    },
    onUpdate: ({ editor, transaction, appendedTransactions }) => {
      // Only the editor's own repair (its empty last line after a list): saved with the writer's next edit, as on the page.
      // Saved at a mere click, it made the move's Undo refuse.
      if (!transaction.docChanged) return;
      const json = editor.getJSON();
      synced.current = JSON.stringify(json);
      onEditRef.current?.(json, editor.getText(), withAppended(transaction, appendedTransactions, editor.state.doc));
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(writable, false); // not an edit: it would write the text this editor still holds over a restored one
  }, [editor, writable]);

  useEffect(() => {
    if (!editor) return;
    const next = JSON.stringify(content);
    if (next === synced.current || editor.isFocused) return;
    synced.current = next;
    editor.commands.setContent(content, { emitUpdate: false });
    // A fresh history: Cmd+Z in the fragment must not take back a change that came from outside.
    editor.view.updateState(EditorState.create({ doc: editor.state.doc, plugins: editor.state.plugins }));
  }, [editor, content]);

  return <EditorContent editor={editor} />;
}
