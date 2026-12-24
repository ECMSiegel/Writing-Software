import { defineAction } from "../core";
import { undoAvailable } from "../../undo/timeline";

defineAction({
  id: "edit.undo",
  label: "Undo",
  group: "Edit",
  where: "editor",
  order: 10,
  changesWriting: true,
  fixedChord: true,
  defaultChord: { key: "z", meta: true },
  enabled: (ctx) => undoAvailable(ctx.project?.id),
  run: (ctx) => void ctx.performUndo("palette"),
});
