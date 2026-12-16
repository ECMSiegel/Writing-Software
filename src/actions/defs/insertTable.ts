import { defineAction } from "../core";

// MN-11: the toolbar's own call, so the palette and the Mac menu put the same 3 by 3 table at the caret.
defineAction({ id: "insertTable", label: "Insert table", group: "Insert", where: "editor", order: 15,
  enabled: (ctx) => !!ctx.editor,
  run: (ctx) => {
    ctx.editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
    ctx.editor?.view.focus();
  } });
