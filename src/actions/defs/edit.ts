import { defineAction } from "../core";
import { redoAvailable } from "../../undo/timeline";

defineAction({ id: "redo", label: "Redo", group: "Edit", where: "editor", order: 20,
  changesWriting: true,
  fixedChord: true,
  defaultChord: { key: "z", meta: true, shift: true },
  enabled: (ctx) => redoAvailable(ctx.project?.id),
  run: (ctx) => void ctx.performRedo("palette") });
defineAction({ id: "keepAsFragment", label: "Move to Fragments", words: ["keep as fragment"], group: "Edit", where: "editor", order: 30,
  changesWriting: true,
  defaultChord: { key: "m", meta: true, shift: true }, yieldsKey: true,
  enabled: (ctx) => !!ctx.writer?.canKeepAsFragment(), run: (ctx) => ctx.writer?.keepAsFragment() });
defineAction({ id: "commentOnSelection", label: "Comment on selection", group: "Edit", where: "editor", order: 40,
  changesWriting: true,
  defaultChord: { key: "m", meta: true, alt: true }, yieldsKey: true,
  enabled: (ctx) => !!ctx.writer?.canComment(), run: (ctx) => ctx.writer?.comment() });
