// Paste without formatting (K9). In the writing it is the plain paste; a text field holds only words, so it gets an
// ordinary one.
import type { AppContext } from "../actions/context";
import { runClipboard } from "../native/clipboard";
import { inTextField } from "../undo/undoKeys";
import type { PaletteOrigin } from "../actions/core";

/** Nothing is awaited before runClipboard: a browser hands over the clipboard only inside the click. */
export async function pasteWithoutFormatting(ctx: AppContext, origin?: PaletteOrigin): Promise<void> {
  const active = document.activeElement;
  // The command palette runs a command with its own box still focused when nothing else had the focus.
  const focus = active?.closest(".command-palette") ? null : active;
  // A Fragment is writing too.
  const writing = !!focus?.matches(".writing-surface, .fragment-text");
  // A dialog's button must not put words into the page behind it.
  const elsewhere = !writing && (inTextField(focus) || !!focus?.closest('[role="dialog"]'));
  const lostField = !!origin?.openedFromTextField && !origin.openerConnected;
  // Writing that has the focus keeps it: a split or "Scroll through sections" has several.
  if (!writing && !elsewhere && !lostField) ctx.editor?.view.focus();
  try {
    const options = {
      ...(ctx.project?.id ? { projectId: ctx.project.id } : {}),
      ...(lostField ? { refuseTarget: true } : {}),
    };
    const action = elsewhere ? "paste" : "pastePlain";
    if (Object.keys(options).length) await runClipboard(action, options);
    else await runClipboard(action);
  } catch (error) {
    ctx.notify((error as Error).message);
  }
}
