# Review of SC-24 (T1075) -- w2c-rev-g, Opus reviewer, 2026-12-17

Verdict: **approve**. CLAIMED: Chromium and WebKit test browsers only; not run in the Mac app.

## What I read
- The card in PLAN-SC.md, notes/SC-24.md, the patch, and `git diff` in copies/SC-24. Three files only: `src/App.tsx` (`rename` body, +5 lines), `src/settings/SettingsDialog.tsx` (`writingSelection` only), new `tests/sc-targets.spec.ts`.
- `writingSelection` now takes the `.ProseMirror` that holds the selection's anchor (`closest` on an Element anchor or on a text node's parent; null-safe). The restore order is right: SettingsDialog's layout cleanup runs before ModalFrame's `prior.focus()`, so the range is back before focus returns (the builder's probe log shows the same thing).
- `rename`: the action re-checks that the same project is open and still holds the entry before `mutate`. Title and field are unchanged.
- copies/MERGE4: `SettingsDialog.tsx` and `tests/sc-targets.spec.ts` are byte-identical to the card's copy, and the `rename` guard is there.

## Checks re-run (in copies/review-SC-24, Node 22)
- TSC `npx tsc -b`: rc 0, no output.
- RATCHET plus GUARDS (one run): 4 files, 35 tests passed.
- Spec type check on tests/sc-targets.spec.ts: rc 0.
- The card's E2E list was not re-run. `SC-24-logs/final-chromium.log` (05:51:05, 38 passed, 0 skipped) is newer than the last edit of every file in the change (App.tsx 05:49:46). Its executed titles match the notes. `final-webkit.log` shows 16/16 for sc-targets.

## The coordinator's question: Settings with the scrolling view OFF
- Probe spec `tests/review-sc24-off.spec.ts`, in my copy only. Mode off, 30 long paragraphs per section, caret in paragraph 20.
- Settings is opened two ways: the menu path (focus stays in the writing) and the Settings button. It is closed with Escape.
- Each case checks four things:
  - the selection's editor, its anchor node and its offset;
  - each scroller's scrollTop, the focused pane and the pane titles;
  - the writes made between open and close (expected: none);
  - for the menu path, that a typed "Q" lands at the caret in the right entry only.
- Cases: one pane; a split of Section 1 and Section 2 with the caret in the left pane and in the right pane; a fragment's text in the Fragments panel (made with Keep as fragment).
- SC-24 code: Chromium 8/8 passed (`review-SC-24-logs/off-new3.log`), WebKit 8/8 passed (`off-new-webkit.log`).
- Old `writingSelection` (doctored in my copy, put back by hand, `cmp` identical to the card's copy):
  - One pane, left pane and fragment: unchanged. The caret, the view and the typing are the same as with SC-24.
  - **Right pane of a split:** closing Settings scrolled that pane from 1121 to 491 (`off-old.log`, `off-old2.log`). With SC-24 it stays at 1121.
- So with the mode off, the only change I found is that a caret in a split's second pane no longer makes that pane jump when Settings closes. Nothing is written in any case, and the button path behaves as before: focus goes back to the button and the selection to the writing.
- This is a fix in the same function, it adds no wording, and it is what the coordinator accepted. It is a change outside the mode, so the owner may want to hear of it. It does not touch saved writing.

## Not checked
- The rename guard's "another project opened" half: no test, as the notes say.
- Cmd+, itself: the page cannot send it, because it is a native menu chord. Hand-test line: notes/SC-24.md "Mac-only check".

## For the merge
- notes/SC-24.md "For the merge" is complete and true. After SC-10 and SC-13 land, re-run sc-targets once in Chromium and once in WebKit.
