# ED-3 notes (T611, wk-ED-2) -- CLAIMED, not VERIFIED

## What changed
- `src/editor/FindBar.tsx`: bar buttons get `onMouseDown={(e) => e.preventDefault()}` (a click never moves focus); a `useRef` + effect focuses "Replace with" when the Replace row turns on; while the bar is open, a document `keydown` listener closes it on Escape.
- `tests/my-find.spec.ts`: five new tests (a, b, c, d, e of the card; (e) opens Settings with the helper `openSettings`, presses Escape, expects Settings gone and the bar still there).

## Differences from the card (told to coordinator by msg)
1. The listener is **capture phase**, not bubble, and skips targets inside `[role="dialog"]`, `[role="menu"]`, `.find-bar`, or any input/textarea/select. Reason: prosemirror-view preventDefaults every Escape in the editor (corrected in "Repair" below: there is no "select parent block" binding), so a bubble listener with `!defaultPrevented` never fires when focus is in the editor (debug run: `doc-cap defaultPrevented=false`, `doc-bub true`, bar still open). Consequence: Escape in the editor with the bar open now closes the bar (before, it did nothing visible). ED-15's picks listener must treat `defaultPrevented` as "already used" as the card says; a capture listener sets it before anything bubbles.
2. Card says test (c) fails on the untouched tree. It passes there: the clicked button holds focus and Escape bubbles to the bar's own handler. It would have regressed with step 2 (focus now stays in the editor) without the capture listener, so it is kept as a guard.
3. Card says (e) passes on the untouched tree; in the first run it failed only because my spec lacked the `openSettings` import (fixed); it passes with the final code.

## Fail-first (untouched FindBar, log `node_modules/.cache/personal-word-beta/v6/ED-3-logs/failfirst.log`)
(a) Escape after Replace toggle + blur: FAILED (bar still there). (b) Match case: FAILED. (d) Replace-with focus: FAILED (`Received: inactive`). (c) passed (see 2). (e) failed with ReferenceError (missing import in my spec), fixed afterwards.

## Checks
- E2E `tests/my-find.spec.ts tests/my-find-project.spec.ts tests/my-undo.spec.ts` (log `.../ED-3-logs/run4.log`): 37 passed, none skipped, no failure.
- GUARDS: 33 pass. TSC: no error in FindBar.tsx or tests; `npx tsc -b` still shows other tasks' errors in `src/editor/pageSpacers.ts`.

## Mac-only check
- In the Mac app (WebKit): Cmd+F, click the Replace toggle with the mouse: the cursor is in "Replace with". Click Match case, press Escape: the bar closes and the cursor returns to the text. With the bar open click in the text, press Escape: the bar closes.

## Limitations lines
- See "Repair", "Left open": Escape in the sidebar with nothing picked and the sidebar unpinned hides the sidebar and also closes the bar.

## Repair (opus-repair-b1, after rev-e1-b1's rejection of 2026-12-10T08:39)
Reviewer ruling kept: Escape is taken first (capture phase) when focus is in this bar's own editor.

### What changed
- `src/editor/FindBar.tsx`: the document Escape listener is split in two.
  - Capture phase: acts only when the target is inside this bar's own editor (`editor.view.dom.contains(target)`) or focus is lost (target is `document.body` or `document.documentElement`), and not inside `[role=dialog]`, `[role=menu]`, `.find-bar`, `input`, `textarea` or `select` (the image caption skip is kept).
  - Bubble phase, for every other target: acts only when `!event.defaultPrevented` and the target is not inside `[role=dialog]`, `[role=menu]`, `[role=listbox]`, `.find-bar`, any `.ProseMirror` (another split pane's editor), or `input`/`textarea`/`select`. I kept the text-field skip on this path as well: the reviewed code skipped text fields everywhere, and the rejection says to keep that skip.
  - Both close the bar the same way (`preventDefault`, `closeFind`, focus this editor) and both are removed on cleanup.
- `tests/my-find.spec.ts`: three new tests. (f) The bar is open, the toolbar Font family dropdown is opened by click, Escape: the listbox closes and the bar stays. (g) Split view with the bar open in the left pane, a click into the right pane's text, Escape: the left bar stays and the right editor keeps focus. (h) The bar is open and two sidebar rows are picked (click, then Shift-click), Escape: the picks clear and the bar stays.

### Fail-first for f, g, h
Temporary code: the old capture guard (acting on any target outside dialog/menu/find-bar/text fields), with the new bubble listener still attached. Log: `node_modules/.cache/personal-word-beta/v6/ED-3-logs/repair-failfirst.log`. Each test fails at the assertion after Escape, not during setup:
```
  ✘  1 tests/my-find.spec.ts:271:1 › Escape in an open toolbar dropdown closes the dropdown and leaves the bar (8.3s)
  ✘  2 tests/my-find.spec.ts:283:1 › split view: Escape typed in the other pane leaves this pane's bar open and focus where it was (7.6s)
  ✘  3 tests/my-find.spec.ts:299:1 › Escape in the sidebar with two rows picked clears the picks and leaves the bar (8.1s)
    Error: expect(locator).toHaveCount(expected) failed   Expected: 1   Received: 0   (my-find.spec.ts:280, :295, :316, the bar-count line after Escape in each)
  3 failed
test-slot: 03:45:43 slot 2 released (ED-3) status=1
```
I then edited the repaired code back in by hand and confirmed it with `cmp` against a saved copy.

### Notes corrections asked for
- (i) What uses Escape in the editor: prosemirror-view. `captureKeyDown` returns true for keyCode 27 (`node_modules/prosemirror-view/dist/index.js:2808`, "Enter, Esc"), and its caller in the keydown handler (`:3237-3238`) then calls `event.preventDefault()`. It does nothing else: it does not change the selection. No Escape binding exists in prosemirror-commands, @tiptap/core or `src/` editor keymaps (grep), so the earlier "selects the parent block" claim was wrong and is corrected above. The listener does not stop propagation.
- (ii) Test (e) (Settings open) never ran validly on the untouched tree: the first run hit a ReferenceError from the missing `openSettings` import. Its fail-first is **not shown**. It passes with the final code. I did not revert `FindBar.tsx` to HEAD in the shared tree to show it.

### Left open (told to reviewer and coordinator by msg)
- Sidebar hide branch: with nothing picked and the sidebar unpinned, the aside's Escape handler (`src/components/ProjectSidebar.tsx`, aside `onKeyDown`) hides the sidebar and focuses its edge but does not call `preventDefault`. So the bubble listener also closes the bar and moves focus to the editor. That file is not mine. Two fixes are possible: exclude `.sidebar` in FindBar's bubble filter, or call `preventDefault` in that branch.
- Dialog with lost focus: if a dialog is open and focus has fallen to `body`, the capture path closes the bar behind it before `ProjectDialogs.tsx:40` (which honours `defaultPrevented`) can close the dialog. The rejection asked for lost-focus capture, so I left this as it is.

### Mac-only check
- (f) In the Mac app: Cmd+F, then click the Font family box in the toolbar and press Escape. The font list closes and the Find bar stays.
- (g) In the Mac app: open two sections side by side, Cmd+F in the left one, click into the right one's text and press Escape. The left Find bar stays, and the caret stays in the right pane.
- (h) In the Mac app: Cmd+F, click one sidebar row, Shift-click another, press Escape. The picks clear and the Find bar stays.
- On macOS WebKit a clicked button may not take focus (focus falls to `body`). The capture path covers that for this editor. Check it by hand: Cmd+F, click Match case, press Escape: the bar closes.

## Document lines
None.

### Checks after the last edit
- E2E(`tests/my-find.spec.ts tests/my-find-project.spec.ts tests/my-undo.spec.ts`), log `node_modules/.cache/personal-word-beta/v6/ED-3-logs/repair-accept.log`: `40 passed (1.2m)`, none failed, none skipped (a to h all pass); `slot 1 released (ED-3) status=0`.
- GUARDS: 3 files, 33 tests passed. TSC (`npx tsc -b`): 0 errors.
