import { defineAction } from "../core";
import { canRedo, redoLast } from "../../undo/stack";

defineAction({ id: "redo", label: "Redo", group: "Edit", where: "editor", order: 20,
  fixedChord: true,
  defaultChord: { key: "z", meta: true, shift: true },
  enabled: (ctx) => canRedo(ctx.project?.id, ctx.project?.revision) || !!ctx.editor?.can().redo(),
  run: (ctx) => {
    // A project change that was undone comes back first; otherwise the editor redoes its own typing.
    if (canRedo(ctx.project?.id, ctx.project?.revision) && redoLast(ctx)) {
      ctx.notify("");
      return;
    }
    ctx.editor?.chain().focus().redo().run();
  } });
defineAction({ id: "keepAsFragment", label: "Keep as fragment", group: "Edit", where: "editor", order: 30,
  defaultChord: { key: "x", meta: true, shift: true },
  enabled: (ctx) => !!ctx.writer?.canKeepAsFragment(), run: (ctx) => ctx.writer?.keepAsFragment() });
defineAction({ id: "commentOnSelection", label: "Comment on selection", group: "Edit", where: "editor", order: 40,
  enabled: (ctx) => !!ctx.writer?.canComment(), run: (ctx) => ctx.writer?.comment() });
