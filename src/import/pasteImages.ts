// Pictures that arrive on the clipboard as files (a screenshot, "Copy image"): which of them can come, and how they go
// in. A file is stored before the text names it, so the page can change in between (CONTRACTS K9).
import type { Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { NodeSelection, TextSelection, type Transaction } from "@tiptap/pm/state";
import { MAX_ASSET_BYTES } from "../assets/assets";
import type { ImageAttrs, ImageInserter } from "../editor/media";
import { emptyReport, pasteNotice } from "../editor/pasteReport";

/** The PNG and JPEG files among what was pasted, and how many other pictures there were. Read it inside the event. */
export function pastedImageFiles(data: DataTransfer): { files: File[]; refused: number } {
  // Both lists name the same files, so the second is read only when the first is empty.
  const all = data.files?.length
    ? Array.from(data.files)
    : Array.from(data.items ?? []).flatMap((item) => (item.kind === "file" ? (item.getAsFile() ?? []) : []));
  const pictures = all.filter((file) => file.type.startsWith("image/") || /\.(heic|heif)$/i.test(file.name));
  const files = pictures.filter((file) => /^image\/(png|jpeg)$/.test(file.type) && file.size <= MAX_ASSET_BYTES);
  return { files, refused: pictures.length - files.length };
}

/** A picture put in last is left selected, and the next letter typed would replace it: the caret goes on to the text after. */
function caretAfter(tr: Transaction) {
  const { selection, doc } = tr;
  if (!(selection instanceof NodeSelection)) return;
  const after = selection.to;
  if (!doc.resolve(after).nodeAfter?.isTextblock) tr.insert(after, doc.type.schema.nodes.paragraph.create());
  tr.setSelection(TextSelection.create(tr.doc, after + 1));
}

/**
 * Stores the files one by one, then puts what was stored at the caret in one undo step, if the writer is still where
 * the paste was (`stillThere`). Answers the note to show, or null when everything came.
 */
export async function insertPastedImages({ editor, files, refused, store, stillThere, onInsert }: {
  editor: Editor;
  files: File[];
  refused: number;
  store: ImageInserter;
  stillThere: () => boolean;
  onInsert: (tr: Transaction) => void;
}): Promise<string | null> {
  const { doc, selection } = editor.state;
  const stored: ImageAttrs[] = [];
  for (const file of files) {
    try {
      stored.push(await store(file));
    } catch (error) {
      console.error("Pasted picture not stored", error);
    }
  }
  let inserted = 0;
  try {
    if (stored.length && stillThere()) {
      const now = editor.state;
      // Words picked out while the file was being stored are not what this paste was aimed at: they stay.
      const aimed = now.doc === doc && now.selection.eq(selection);
      const at = aimed ? { from: now.selection.from, to: now.selection.to } : now.selection.to;
      editor
        .chain()
        .command(({ tr }) => {
          closeHistory(tr).setMeta("paste", true).setMeta("uiEvent", "paste");
          onInsert(tr);
          return true;
        })
        .insertContentAt(at, stored.map((attrs) => ({ type: "image", attrs })))
        .command(({ tr }) => {
          caretAfter(tr);
          return true;
        })
        .run();
      if (editor.state.doc !== now.doc) inserted = stored.length;
      editor.view.dispatch(closeHistory(editor.state.tr)); // what is typed next is a step of its own, however soon
    }
  } catch (error) {
    console.error("Pasted picture not put in", error);
  }
  return pasteNotice({ ...emptyReport(), pictures: refused + files.length - inserted }, inserted > 0);
}
