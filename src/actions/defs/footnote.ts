import { insertTextFootnote } from "../../research/footnoteInsert";
import { defineAction } from "../core";

// Inserts a text footnote at the caret via insertTextFootnote (mark and record in one undo step).
// No default key, not in the menu bar, no toolbar button; assignable in Settings > Shortcuts.
defineAction({
  id: "footnote.insert",
  label: "Insert footnote",
  group: "Insert",
  order: 25,
  where: "editor",
  changesWriting: true,
  menuBar: false,
  words: ["footnote", "note", "endnote"],
  enabled: (ctx) => !!ctx.editor && !!ctx.project,
  run: (ctx) => {
    if (ctx.editor) insertTextFootnote(ctx.editor);
  },
});
