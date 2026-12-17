# SC-11b -- A clicked section is the one named, also when it is short (T1073)

w2c-opus-i, 2026-12-17, in copies/MERGE (/private/tmp/claude-501/s/206278529272/scratchpad/copies/MERGE). CLAIMED: Chromium only; not run in the Mac app.

## Ruling (coordinator)
After a reveal (a row click, or any jump through revealSection), the revealed section is the viewed one for the title, the lit row, the progress line and the footer, until the reader scrolls. Then the top-third rule takes over. The window's own corrections, sections loading and SC-23b's hold do not end it. When the manuscript fits the window, the caret rule still applies.

## Change (originals kept in scratchpad/sc11b-orig/)
- `src/components/sectionView.ts` (+12): a pin per scroller (WeakMap of `{id, at}`). `pinView` sets it; `unpinView(scroller, inputAt)` clears it only when the reader's input came after the pin. `viewedSlot` uses the pinned slot's index when it exists. All four readings still come from this one function: useViewedSection for the title, row and footer, and useWriteProgress for the line.
- `src/editor/useSectionWindow.ts` (+2): `scrollToTop`, which is the reveal's scroll, calls `pinView(el, id)`.
- `src/editor/useViewedSection.ts` (+14): wheel, touchmove, keydown and pointerdown on the scroller record the time of the reader's input. A scroll event within 400 ms of that input clears the pin.
  - Corrections, loading sections and the hold have no input of their own, so they keep the pin.
  - A key that itself starts a reveal comes before the pin is set, so it does not clear it.
  - Typing that does not scroll leaves the pin; typing that scrolls clears it. The return to the caret is also a scroll after a key, so it clears it too.
- The "manuscript fits" rule (the caret's section) still overrides in `useViewedSection`. The progress line's rule is unchanged except for the pin.
- `tests/sc-follow.spec.ts`: new case "a short section clicked in the sidebar is the one named until the reader scrolls" (continuous view; Section 2 is short). It clicks the row and waits for Section 2 at the top. It checks that the title, the lit row and the active line name Section 2. Then a 40 px wheel: the title becomes the section under the top third (computed in the test), and the frame-by-frame record of names is exactly `["Section 2", <that section>]`, so nothing flickers between. sc-reveal.spec.ts is untouched.

## Fail-first
On the merge tree before the change (`SC-11b-logs/failfirst.log`): `Expected: "Section 2"  Received: "Section 3"`, 1 failed.

## Checks (final MERGE tree, Node 22)
- `npx tsc -b`: no output.
- Spec type check (WORKER-BRIEF command) on tests/sc-follow.spec.ts: no errors.
- `npx vitest run src/fileSize.test.ts src/editor/sectionWindow src/editor/scrollAnchor src/components`: 16 files, 167 passed. None of the changed files has its own unit test.
- E2E, once (`SC-11b-logs/final.log`): sc-follow, sc-reveal, sc-steady, sc-progress-redraw, sc-off, scrollspy and sidebar-selection.
  - Result: `Running 136 tests using 3 workers` ... `136 passed (3.1m)`, status=0.
  - Per spec (passed/failed/skipped): sc-follow 7/0/0, sc-reveal 11/0/0 (:137, :179 and :206 pass), sc-steady 18/0/0, sc-progress-redraw 3/0/0 (4 App renders in both views), sc-off 4/0/0, scrollspy 64/0/0, sidebar-selection 29/0/0.

## Mac-only check
Continuous view, Scroll through sections on: click the row of a short section. The title, lit row, line and footer name it. One small trackpad scroll: the section under the top third is named, with no flash of another name. Repeat with the scroll bar, and with Page Down.

## Coordinator's review and addition (2026-12-17, about 04:15)
Read line by line; the approach is right. One gap closed: a scroll-bar drag sends no event between press and release, and an overlay scroll bar may send none at all, so the clicked section could have stayed named for a whole drag. Now a held pointer counts as the reader's input until it is released, and a pinned section that has left the view is never named (sectionView.ts `shown`). New case in sc-follow.spec.ts, "a clicked section is not named once it has left the view, however the view was moved": failed with `shown` doctored out ("Section 2" still named), passes with it. The pointer-held path itself has no test of its own: real scroll-bar drags go on the Mac hand sheet.

## Second repair (coordinator, 2026-12-17, about 07:00)
- Rejected by w2c-rev-h for one thing (REVIEW-SC-10-2.md): a clicked section that left the view and came back with no input was named again.
- Fix, in copies/BASE3, `src/components/sectionView.ts` `viewedSlot`: the pin remembers when its section was first seen out of view (`gone`). Seen back after more than 250 ms, the pin is deleted; sooner, it stays, because SC-23b's hold (200 ms) may be putting the section back.
- Test: sc-follow.spec.ts, "a clicked section is not named once it has left the view, however the view was moved", now also brings Section 2 back low in the view and expects Section 1. On the old code: Expected "Section 1", Received "Section 2". Final code: sc-follow and sc-progress-redraw 11 passed (Chromium). CLAIMED.
