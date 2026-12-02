import { defineAction } from "../core";
import { canUndo, lastEditorTransactionAt, lastUndoAt, undoLast } from "../../undo/stack";

defineAction({
  id: "edit.undo",
  label: "Undo",
  group: "Edit",
  where: "editor",
  order: 10,
  fixedChord: true,
  defaultChord: { key: "z", meta: true },
  enabled: (ctx) => canUndo(ctx.project?.id, ctx.project?.revision) || !!ctx.editor?.can().undo(),
  run: (ctx) => {
    const editor = ctx.editor;
    const editorCanUndo = !!editor?.can().undo();
    const editorIsNewer = lastEditorTransactionAt(ctx.activeEntryId) > lastUndoAt();
    if (editorCanUndo && editorIsNewer) {
      editor?.chain().focus().undo().run();
      return;
    }
    if (undoLast(ctx)) {
      ctx.notify("");
      return;
    }
    if (editorCanUndo) editor?.chain().focus().undo().run();
  },
});
