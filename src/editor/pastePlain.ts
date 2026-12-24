// Paste without formatting (K9). In the writing it is the plain paste; a text field holds only words, so it gets an
// ordinary one.
import type { AppContext } from "../actions/context";
import { runClipboard } from "../native/clipboard";
import { inTextField } from "../undo/undoKeys";

/** Nothing is awaited before runClipboard: a browser hands over the clipboard only inside the click. */
export async function pasteWithoutFormatting(ctx: AppContext): Promise<void> {
  const active = document.activeElement;
  // The command palette runs a command with its own box still focused when nothing else had the focus.
  const focus = active?.closest(".command-palette") ? null : active;
  // A Fragment is writing too.
  const writing = !!focus?.matches(".writing-surface, .fragment-text");
  // A dialog's button must not put words into the page behind it.
  const elsewhere = !writing && (inTextField(focus) || !!focus?.closest('[role="dialog"]'));
  // Writing that has the focus keeps it: a split or "Scroll through sections" has several.
  if (!writing && !elsewhere) ctx.editor?.view.focus();
  try {
    await runClipboard(elsewhere ? "paste" : "pastePlain");
  } catch (error) {
    ctx.notify((error as Error).message);
  }
}
