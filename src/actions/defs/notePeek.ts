import { defineAction } from "../core";

// Shows the note of the footnote number next to the caret in the right margin until the caret moves or
// Escape is pressed. No default key. The editor's NotePeekHost listens for the event.
defineAction({
  id: "research.peekNote",
  label: "Peek at note",
  group: "Go",
  where: "editor",
  enabled: (ctx) => !!ctx.project,
  run: () => {
    window.dispatchEvent(new Event("personal-word:peek-note"));
  },
});
