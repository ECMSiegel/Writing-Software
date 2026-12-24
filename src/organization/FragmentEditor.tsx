import { useEffect, useRef } from "react";
import { Plugin, type Transaction } from "@tiptap/pm/state";
import { EditorContent, Extension, useEditor, type Editor, type JSONContent } from "@tiptap/react";
import { postNotice } from "../components/noticeQueue";
import { documentExtensions } from "../editor/extensions";
import { tooDeep } from "../editor/live/paste";
import { getShortcutOverrides, resolveChord } from "../shortcuts/store";
import { withAppended } from "./commentTransfer";

/** A paste that would leave the fragment too deep to save is refused, as in a section (editor/live/paste.ts). */
const fragmentPaste = Extension.create({
  name: "fragmentPaste",
  addProseMirrorPlugins() {
    // From the event until the microtask after it: a paste of table cells carries no mark of its own.
    let pasting = false;
    return [new Plugin({
      filterTransaction: (tr) => !pasting || !tr.docChanged || !tooDeep(tr, (text) => postNotice({ text, first: true }), "a fragment"),
      props: {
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
  editable,
  onEdit,
}: {
  title: string;
  content: JSONContent;
  editable: boolean;
  /** `change` is the edit as made: comments are carried through it. */
  onEdit?: (content: JSONContent, text: string, change?: Transaction) => void;
}) {
  const onEditRef = useRef(onEdit);
  onEditRef.current = onEdit;
  const writable = editable && !!onEdit;
  const synced = useRef(JSON.stringify(content));
  const editor: Editor | null = useEditor({
    extensions: [...documentExtensions(), fragmentPaste],
    content,
    editable: writable,
    editorProps: {
      // The writer's own Strikethrough key: the library's is off (editor/extensions.ts), and no action runs in here.
      handleKeyDown: (_, event): boolean =>
        resolveChord(event, getShortcutOverrides()) === "strikethrough" && !!editor?.commands.toggleStrike(),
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
    editor.view.dom.setAttribute("aria-label", "Fragment text: " + title);
  }, [editor, title]);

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
  }, [editor, content]);

  return <EditorContent editor={editor} />;
}
