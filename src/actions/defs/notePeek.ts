import { defineAction } from "../core";
import { peekRoom } from "../../research/NotePeek.tsx";
import { markerElementNextToCaret } from "./openNote";

// Shows the note of the footnote number next to the caret in the right margin until the caret moves or
// Escape is pressed. No default key. The editor's NotePeekHost listens for the event. It never does nothing:
// with no number next to the caret, or no room beside the page, a notice says why.
defineAction({
  id: "research.peekNote",
  label: "Peek at note",
  group: "Go",
  where: "editor",
  enabled: (ctx) => !!ctx.project,
  run: (ctx) => {
    const marker = markerElementNextToCaret(ctx.editor);
    if (!marker) {
      ctx.notify("No footnote number next to the caret.");
      return;
    }
    if (!peekRoom(marker)) {
      ctx.notify("No room beside the page to show the note -- use Open note at caret.");
      return;
    }
    // Only the editor holding the keyboard answers, and the keyboard may have been left on a row or a button.
    ctx.editor?.view.focus();
    window.dispatchEvent(new Event("personal-word:peek-note"));
  },
});
