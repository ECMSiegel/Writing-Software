import { defineAction } from "../core";
import { insertPageBreak, takesPageBreak } from "../../editor/pageBreakKeys";

defineAction({ id: "link", label: "Add link", group: "Insert", where: "editor", order: 10,
  changesWriting: true,
  enabled: (ctx) => !!ctx.writer, run: (ctx) => ctx.writer?.link() });
defineAction({ id: "insertPageBreak", label: "Insert page break", group: "Insert", where: "editor", order: 20,
  changesWriting: true,
  defaultChord: { key: "Enter", shift: true }, fixedChord: true,
  enabled: (ctx) => !!ctx.editor && takesPageBreak(ctx.editor),
  run: (ctx) => { if (ctx.editor) { ctx.editor.commands.focus(); insertPageBreak(ctx.editor); } } });
