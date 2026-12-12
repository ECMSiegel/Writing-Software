# CI-3a -- Fade marks the app sets on the next frame, read at once (T788, fu3-a)

Verdict: **TEST fault.** No product code changed. CLAIMED, not VERIFIED.

## Cause, in plain words
Panels that scroll show a soft fade at an edge with more content beyond it. The app marks those edges with
`data-scroll-top` / `data-scroll-bottom`, and it updates the marks on the next animation frame after a scroll, a
resize or a change of content (`watchScrollFade`, `src/components/scrollFade.ts:40`: `schedule` ->
`requestAnimationFrame(apply)`). `expectQuiet` in `tests/fp-quiet-scroll.spec.ts` read the marks once, straight
after the test itself had changed the panel:
- `:103` (Settings dialog): `openAllGroups` opens six groups (each click scrolls the panel), then sets
  `scrollTop = 0`; the marks were read a few milliseconds later. If no frame has been drawn in between, the panel
  still carries the marks from where it was scrolled (`data-scroll-top="1"`) -> "data-scroll-top at the top:
  expected false, received true" (the runner's message, run 2, 3 of 3 tries).
- `:147` (fragment panel): a click opens a 500-word fragment; the content grows, the MutationObserver schedules the
  update for the next frame, and the marks were read at once -> "data-scroll-bottom at the top: expected true,
  received false" (the runner's message, run 1, 2 of 3 tries).
A person cannot see a mark one frame (about 16 ms) late; the app is right one frame later. On the runner, headless
Chromium drew frames far apart (see the evidence), so the read landed before the frame.

## Evidence
- Run 2 traces of `:103`, all three tries (unzipped under `node_modules/.cache/personal-word-beta/v6/CI-3a-scratch/`
  `try0`, `try-retry1`, `try-retry2`; snapshot back-references resolved by script, `CI-3a-scratch/snap.py` and the
  resolver run inline):
  - try 0: tabpanel `__playwright_scroll_top_=1534`, both marks set (41584.7, 41595.8: before the reset); the
    `scrollTop = 0` evaluate runs between 41595.8 and 41597.9; the snapshot at 41597.9 has NO scroll-top
    attribute (scrollTop 0) and still `data-scroll-top="1" data-scroll-bottom="1"`; every later snapshot to the
    failing read's after-snapshot (41610.6) resolves to the same: scrollTop 0, both marks still set. The read
    ended at 41609.9, about 12 ms after the reset. The last screencast frame was at 41574.0 (gaps before it 18 to
    38 ms): no frame was drawn between the reset and the read, so `apply` had not run.
  - retries 1 and 2: the same shape (full snapshots at 43006.9 and 44261.5: scrollTop 0, both marks set); the
    reads ended at 43025.1 and 44276.5, about 20 and 17 ms after the reset.
  - So at the read: scrollTop 0 with the stale `data-scroll-top`. The trace ends at the failure, so it cannot show
    the mark clearing a frame later; the doctored run of the new test below does (the poll passes with no further
    input, so the app does catch up -- not a flag that stays wrong).
- `:147` has no run-1 artifacts (only run 2's were downloaded); the cause there is the log message
  (`run1-plain.txt` lines 1694-1696, 2148-2208: "data-scroll-bottom at the top", expected true, received false)
  plus the mechanism, and the doctored run reproduces the same message. Inferred, not traced.
- Why the runner fails 3 of 3 and this Mac does not: inferred (headless Chromium on the runner drawing frames 18 to
  100 ms apart in this test; here they come faster than Playwright's round trips).

## What changed
`tests/fp-quiet-scroll.spec.ts`, helper `expectQuiet` only (used by Settings, Comments, fragments, Prose issues,
Find hits, command palette and project Settings tests): the two marks are now read together and polled
(`expect.poll(() => marks(loc)).toEqual({ top: false, bottom: true })` at the top, `{ top: true, bottom: false }`
at the end, which also folds the old single read of `top` at the end into the poll). The overflow and
`scrollbar-width` checks stay single reads (they do not wait on a frame). No blind wait, no longer timeout,
nothing skipped. Labels keep the old wording, so a real failure still names the surface.

Left as they are, on purpose:
- `expectHiddenNoFade` and the History "Versions panel has no fade" check: they assert that no mark exists on a
  surface with no watcher at all; an early read cannot fail them.
- The shots test's `waitForTimeout(100)` before each screenshot: pre-existing, screenshots only, asserts nothing.

## Other specs that read the marks (card step 3)
- `tests/scroll-fade.spec.ts`: already double-rAF after each scroll and polls the marks (`expect.poll(...)`). Fine.
- `tests/sidebar-context-menu.spec.ts:534`: `not.toHaveAttribute` (a retrying web-first check). Fine.
- `tests/my-settings-tabs.spec.ts:327` (one-shot read of `data-scroll-bottom` after clicking the Shortcuts tab):
  NOT the same class. The Settings page re-attaches the watcher on every tab change
  (`src/settings/SettingsPage.tsx:414-417`, effect on `[needle, tab, project]`), and `watchScrollFade` calls
  `apply()` synchronously when it attaches (`scrollFade.ts:41`), so the mark is set in the click's own commit
  (React flushes the effects of a discrete event such as a click synchronously -- inferred from React's documented
  behaviour, not measured). The strip tests in that file (`:390-400`) already poll. Not touched; CI-3r's sweep can
  still list it if it ever fails.

## Fail-first (doctored: every requestAnimationFrame callback delayed 150 ms)
A temporary hook at the top of the spec (`test.beforeEach` + `page.addInitScript` wrapping
`window.requestAnimationFrame` in a 150 ms `setTimeout`, and `cancelAnimationFrame` -> `clearTimeout`), removed by
hand afterwards (grep below). CI-3r's injection script did not exist yet
(`docs/agent-work/2026-12-09-0.6.0/tools/ci-timing/` absent at 23:4x). `CI=1 --workers 1 --retries 0 --trace
retain-on-failure`, `-g "Settings dialog keeps|fragment panel hides"`:
- Old test, `--repeat-each 3` (`v6/CI-3a-logs/failfirst-old.log`): **4 of 6 FAILED, each with the runner's
  message**:
  - Settings (2 of 3): `Error: Settings tab panel data-scroll-top at the top ... Expected: false Received: true`
    at `expectQuiet` (`:33` with the hook, the runner's `:24`).
  - Fragment panel (2 of 3): `Error: fragment panel data-scroll-bottom at the top ... Expected: true Received:
    false` at `expectQuiet` (`:34` with the hook, the runner's `:25`).
  - The 2 that passed (inferred): a delayed callback was already pending, or a slow round trip on the busy Mac let
    `apply` land before the read; the 150 ms delay starts at a random point relative to the test's steps.
- New test, same hook, `--repeat-each 5` (`failfirst-new.log`): **10 of 10 passed** (5 Settings, 5 fragment panel; `10 passed (5.0m)`, slot released status=0). The
  polls passed with no further input, so under a 150 ms frame delay the app's marks do catch up: a late mark, not a
  wrong one. (The Mac was very busy: load average about 920, the build took 21 minutes.)

## Checks
- TSC: `npx tsc -b` exit 0 (with the hook in; re-run after removing it: exit 0).
- GUARDS: `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: 3 files, 33 tests passed (re-run after the hook was removed).
- Hook gone: `grep -n "TEMP\|FAIL-FIRST\|setTimeout\|requestAnimationFrame" tests/fp-quiet-scroll.spec.ts` finds nothing (exit 1);
  `git diff --stat`: 1 file, 9 insertions, 4 deletions (the `marks` helper and `expectQuiet` only).
- Repeats (`v6/CI-3a-logs/repeats.log`, `CI=1 --workers 1 --retries 0 --trace retain-on-failure`, as GitHub), the
  whole file, undoctored, `--repeat-each 3`: **39 passed (12.1m)** (13 tests x 3, every `expectQuiet` caller
  included), 0 failed, 0 skipped, slot released status=0. This Mac never reproduced the runner's failure without the
  doctoring, so these repeats show the fix does no harm; the doctored run above is what shows it holds when the
  frame comes late. Three repeats, not more: the Mac was at a load average of about 900 with four other workers
  sharing two slots.

## Mac-only check
None for the product (no product change). Hand-test sanity line that already holds: in the Mac app, open Settings >
Shortcuts, open every group, scroll down and back to the very top: the top edge shows no fade, the bottom edge
does; at the very end only the top edge fades.

## Document lines
None.
