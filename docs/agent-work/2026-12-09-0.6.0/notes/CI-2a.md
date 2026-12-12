# CI-2a -- Why ap-switch:199 fails on the runner, and the real fix (T785, fu2-a)

Verdict: **TEST fault.** No product code changed. CLAIMED, not VERIFIED.

## Cause, in plain words
The test clicked the first paragraph and pressed keys about 10 ms later. The editor (ProseMirror) learns where a
click or an arrow key put the caret only on the browser's `selectionchange` that follows, and Backspace acts on the
editor's *own* caret. On the GitHub runner the keys got there first: the editor still had its caret at the start of
the text (where it sits after the section opens), and Backspace at the start of the first paragraph does nothing
(ProseMirror's `stopNativeHorizontalDelete`: `endOfTextblock("backward")` is true, so it swallows the key, no change,
nothing to undo). The `End` key never helped: under Playwright on a Mac, `End` is sent as `scrollToEndOfDocument:` (a
scroll command), so the caret always came from where the click landed.

A real person cannot press a key 10 ms after a click, so this is a test race, the same family as ED-16b (palette
opened before the caret was read) and RP-17b (keys before ProseMirror's post-focus timer).

## Evidence
- Runner `error-context.md`, all three Chicago tries (identical): editor `[active]`, text intact ("Tide pools
  matter." + mark 1 ... all six marks), **Undo disabled** -- Backspace changed nothing at all (a caret at the line end
  would have removed the mark; a caret before the mark would have removed the full stop). Both APA tries: text intact,
  Undo enabled only by the style switch. No card, peek, menu or dialog open.
- Runner traces (unzipped under `node_modules/.cache/personal-word-beta/v6/CI2-a-scratch/<try>/`): Chicago try 1:
  Introduction click ends 282653, click on `<p class="current-line">` at (775, 240.66) ends 282736, End 282739-282743,
  Backspace 282745-282750 -- keys 3 to 14 ms after the click returned. Retries 1 and 2 the same shape (click ends
  290443 / 298180, Backspace 14 / 20 ms later). APA: click 307843-307913, End, ArrowLeft, Backspace by 307955. DOM
  snapshots keep `current-line` on paragraph 1 throughout (the editor's caret stayed in paragraph 1) and show no
  change in it after Backspace. Screencast frames (800x450) show the text unchanged; no caret is drawn in them.
- Playwright 1.64.1 `coreBundle.js`, mac editing commands: `"End": "scrollToEndOfDocument:"`,
  `"Home": "scrollToBeginningOfDocument:"`.
- ProseMirror 1.42.6 `captureKeyDown`: Backspace -> `stopNativeHorizontalDelete(view, -1)` reads `view.state.selection`;
  at the start of a textblock it returns true (key swallowed); beside an inline node (the mark) it deletes it itself.
- Local probe (temporary test, removed; logs `v6/CI2-a-logs/diag1.log`, `diag2.log`, `diag3.log`): here the order
  is always mousedown -> focus transaction (caret 1) -> `selectionchange` -> `pointer` transaction (caret 20, the line
  end) -> keydown End -> keydown Backspace -> mark deleted. The click at the paragraph's centre is right of the text
  (`posAtCoords` = 20 = line end; the line ends at x 632, paragraph 463..1087), so width and fonts were not the issue.
  CPU throttling 4x and 8x, and a 60-150 ms busy main thread at focus, mousedown or before the click, did NOT
  reproduce it locally: the `selectionchange` was always read before the keys. Why the runner's order differs is
  inferred (Blink runs input events ahead of other queued tasks when the thread has a backlog; on the runner the
  Chicago click came about 30 ms after the section opened, while the app was still busy with it), not measured.
  Chicago failing more than APA fits that (the APA click comes after the Settings dialog, later and calmer), also
  inferred.

## What changed
`tests/ap-switch.spec.ts`, the two "Backspace removes the mark..." tests only: no `End`; the editor takes focus first
and the test lets ProseMirror's 20 ms post-focus timer pass (a 20 ms timer set after it runs after it -- RP-17b); a
click near the right edge of the first paragraph; then `expect.poll` until the editor's own caret
(`editor.state.selection.head`) is at the end of the first paragraph; under APA, ArrowLeft and a poll until it is one
before (before the full stop, after the citation); then Backspace. No blind wait, no longer timeout, nothing skipped.
Why focus first: with the caret's `selectionchange` held back (the doctored run below), a click that also focuses
the editor lost its caret for good -- ProseMirror's focus timer put the old caret (1) back on the page -- so a poll
alone could not have passed.

## Fail-first (doctored: the click's `selectionchange` held back 400 ms, then delivered)
A temporary hook in the test (window capture listener stopping `selectionchange` for 400 ms after the next mousedown,
then a synthetic one), removed afterwards. `CI=1 --workers 1 --retries 0`:
- Old test, `--repeat-each 2` (`v6/CI2-a-logs/failfirst-old.log`): 4 of 4 FAILED, each at the runner's line and
  message: `expect(locator).toHaveCount(expected) failed ... Expected: 5 Received: 6` (`ap-switch.spec.ts:222`, the
  old 216 plus the hook). Error contexts match the runner's: Chicago Undo disabled, "Tide pools matter." intact; APA
  text intact.
- First version of the fix (poll only, no focus first), `--repeat-each 3` (`failfirst-new.log`): 6 of 6 failed at
  the poll, `Expected: 20 Received: 1` (Chicago) / `Expected: 21 Received: 1` (APA) -- the focus timer case above.
- Final fix, `--repeat-each 3` (`failfirst-new2.log`): 6 of 6 passed.

## Checks
- TSC: `npx tsc -b` exit 0.
- GUARDS: 3 files, 33 tests passed.
- Repeats (`v6/CI2-a-logs/repeats.log`, `CI=1`, `--workers 1 --retries 0 --trace retain-on-failure`, as GitHub):
  the two Backspace tests alone `--repeat-each 30`: **60 passed (9.6m)**; the whole file in order `--repeat-each 5`:
  **30 passed (5.1m)** (6 tests x 5). Nothing failed, nothing skipped. This Mac never reproduced the runner's failure
  without the doctoring, so these repeats show the fix does no harm here; the doctored run above is what shows it
  holds when the caret is read late.

## The run's retried-then-passed tests (no artifacts for them; read from the run log)
- `fp-note-peek.spec.ts:43` (selection empty: expected "Evi" 0..3, received a caret at offset 2): plausibly the SAME
  family. The test clicks the editor (which focuses it) and at once sets the page selection with
  `setBaseAndExtent`; ProseMirror's 20 ms post-focus timer then puts its own caret (the click's, offset 2) back on
  the page when it has not read the new selection yet. Offset 2 collapsed is exactly that. Not fixed here (another
  file, no trace): the fix would be the RP-17b pattern (focus, let the timer pass, then set the selection and poll
  the editor's selection).
- `my-toolbar.spec.ts:8` (no `strong` after Bold from the palette): plausibly the same family -- `selectText` sets the
  page selection and the palette opens at once; if the editor had not read the selection, Bold applies to an empty
  caret. Inferred only; not fixed.
- `my-toolbar-more.spec.ts:49` (Enter on a focused Align option did nothing): not the editor's caret; a popover
  focus/keyboard timing question. Different cause, listed only.
- `fp-quiet-scroll.spec.ts:147` (fragment panel `data-scroll-bottom` false at the top): a scroll-edge flag read before
  the panel measured itself; unrelated to the caret. Listed only.

## Mac-only check
None for the product (no product change). For the hand-test sheet, a sanity line that already holds: in the Mac app,
click at the end of a line that ends with a footnote number, press Backspace: the number goes and its note stays in
Research; Cmd+Z brings the number back. Same under APA with the cursor just before the full stop after an in-text
citation.

## Document lines
None.
