import { expect, type Locator } from "@playwright/test";

/**
 * Wait until the editor has caught up with the page (CI-3b). Pass the editor element (`el.editor` on it is Tiptap's
 * editor). It returns once:
 *   1. the editor has focus, ProseMirror's focus handler has run, and its post-focus timer has run (on focus ProseMirror sets a 20 ms timer that
 *      puts the editor's own selection back on the page when it differs: it would undo a selection set before it ran);
 *   2. the editor's own selection (`state.selection` anchor and head) is the page's selection
 *      (`getSelection()`, mapped with the public `view.posAtDOM`).
 * ProseMirror reads a selection made on the page (a click, arrow keys, `selectText`, `setBaseAndExtent`) only on the
 * `selectionchange` that follows, and only while it has focus; a command or a key sent before then acts on the old
 * selection. Order of use: give the editor focus, call this, set the selection, call this again, then act. (Called
 * only after a selection that also gave focus, it can pass on the old selection the timer put back, so the test
 * should still assert the selection it means.) No blind wait: step 1's 25 ms timer only puts it after that 20 ms timer (as CI-2a).
 */
export async function editorCaughtUp(editor: Locator) {
  // Focus, and ProseMirror's own focus handler has run (it adds the class and starts the timer).
  await expect
    .poll(() => editor.evaluate((el: any) => el.editor.view.hasFocus() && el.classList.contains("ProseMirror-focused")))
    .toBe(true);
  // The focus handler set its 20 ms timer before the poll above saw the class, so a 25 ms timer set now runs after it
  // (timers run in due order). This orders the two timers; it is not a guess at how long anything takes.
  await editor.evaluate(() => new Promise((done) => setTimeout(done, 25)));
  await expect
    .poll(() =>
      editor.evaluate((el: any) => {
        const view = el.editor.view;
        const own = `${view.state.selection.anchor}-${view.state.selection.head}`;
        const s = el.ownerDocument.getSelection();
        if (!s?.anchorNode || !el.contains(s.anchorNode) || !el.contains(s.focusNode)) return `editor ${own}, page outside the editor`;
        const page = `${view.posAtDOM(s.anchorNode, s.anchorOffset)}-${view.posAtDOM(s.focusNode, s.focusOffset)}`;
        return page === own ? "caught up" : `editor ${own}, page ${page}`;
      }),
    )
    .toBe("caught up");
}
