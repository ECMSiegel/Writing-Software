import { defineAction } from "../core";

defineAction({ id: "insertTable", label: "Insert table", group: "Insert", where: "editor", order: 15,
  changesWriting: true,
  enabled: (ctx) => !!ctx.editor,
  run: (ctx) => {
    ctx.editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
    ctx.editor?.view.focus();
  } });
