# Second review of SC-16 (T1061) -- w2c-rev-j, Opus reviewer, 2026-12-17

Verdict: **approve**. All four points of the first rejection are closed, rulings 1 to 4 and the amendment are built and tested, and nothing the writer would meet in normal use is broken. Two things for the merge, and two test gaps, are listed at the end. CLAIMED: Chromium and WebKit test browsers only; not run in the Mac app.

## What I read
- The card (PLAN-SC.md), notes/REVIEW-SC-16.md, notes/SC-16.md ("Repair", "Amendment"), COORDINATOR-LOG.md's rulings.
- `git diff` in copies/SC-16M: `src/App.tsx`, `src/app/EditorArea.tsx`, `src/app/useSectionScroll.ts`, new `src/app/useSectionJumps.ts`, new `tests/sc-jumps.spec.ts` (and SC-15's lines, reviewed in REVIEW-SC-15-2.md). Read beside `src/editor/reveal.ts`, `useSectionWindow.ts` (`restoreAnchor`, hold), `SectionSlots.tsx` (`onScroller` is registered in a passive effect), `split.ts` (`select`, `focusPane`).

## Checks
- **Patches.** A fresh extract of SC-16M's base commit with `SC-16.patch` then `SC-15.patch` applied (`git apply`) is byte-identical (`cmp`) to SC-16M for all ten files, and `diff -r` of `src` and `tests` shows nothing else. SC-16.patch holds no SC-15 line. Both patches (07:26:34) are newer than the last edit (sc-undo, 07:25:35).
- **Logs not rerun:** `shared-sc2.log` (07:22:57, 126 passed), `cards-final.log` (07:28:58, 257 passed, 8 skipped declared, 1 failed = comments:38, known), `webkit-final2.log` (07:31:38, `browser: webkit`, 21 passed) are all newer than the last src edit (App.tsx 07:18:00). The fail-first logs show the five new sc-jumps cases red as the notes say (ff-chromium, ff-chromium-2, ff-webkit, ff-remount2).
- In my copy (copies/review-SC-16M, = SC-16M plus probe files): `npx tsc -b` 0; strict spec type check of sc-jumps, sc-panes and my probes 0; RATCHET + GUARDS 35 passed; App.tsx 2386.
- **WebKit, the shared scroll specs on the final tree** (never run there by the repair; `shared-webkit.log`, `browser: webkit`): sc-steady, sc-undo, sc-reveal, sc-arrows, sc-follow: 87 passed (identity included), 1 failed: `sc-reveal.spec.ts:287` (end by hand; the view goes 4173 -> 3245 the next frame and stays). **Not these cards':** it fails 4 of 4 in WebKit the same way on the base tree and on base + SC-16 alone (`r287-review-SC-16M-base.log`, `r287-review-SC-16M-only16.log`, `r287-review-SC-16M.log`; trees copies/review-SC-16M-base and -only16). For the coordinator: a WebKit failure older than SC-15/16, from the joined base (SC-12/10/10b/23b).
- **Amendment fail-first, my own:** `appCtx().select` doctored back to `selectEntry(entryId)` (copies/review-SC-16M-docA): sc-steady:385 continuous 100% and 125% go red (`docA.log`), as the notes say.

## Probes (`tests/review-j*.spec.ts`; logs in `v7/review-SC-16M-logs/`: probe-chromium.log, probe-chromium2.log, probe-webkit.log, base-J3.log, docA/B/C.log, shared-webkit.log)
Same results in Chromium and WebKit unless said.

| Probe | Result |
|---|---|
| P1/P2 (the first review's) sidebar Find-in-project hit, short and deep | pass: Find open, match current in 35 and in view |
| P3 a comment's Go to passage from the Comments page, deep | pass |
| P4 Go to (deep), then at once a row click on 5 | pass: 5 on top, caret at start, view still |
| P5 Find in 3: next x5, Replace one, Replace all | pass: only Section 3 changed and saved |
| J5 Find in 3: next x3, previous x3 | every current match in Section 3 |
| P6 reattach: select in 25, then in 24 | **Attach disabled** (was enabled); the comment stays where it was |
| P7 deep Go to, pages 50/150, continuous 100/150 | pass, title Section 25 |
| P8 deep Go to while a scroll is still running | pass (was red) |
| P9 palette Go to Section 30 | pass |
| K2a Go to on 25 still waiting, then a plain row click on 25 | the kept action runs once: marker selected, caret in 25 |
| K2b Go to on 25 still waiting, then the sidebar Find hit in 25 | Find wins; the marker is not selected |
| J1c Go to waiting, then Section 25 deleted | nothing happens later; view unchanged |
| J1d Go to waiting, then a row click on 5 | 5 stays; no later jump to 25 |
| J2 how long a deep Go to waits (click to focus) | pages 81/85 ms, continuous 54/54 ms (Chromium/WebKit) |
| J4 mode OFF, split of 2 and 5: comment Go to passage on 5 (other pane), then on 6 (not shown) | both selected in the right pane |
| J3 Split section at cursor (palette), deep in a long section | no reveal: the text stays (continuous +88 px, pages +392 px for the new page); see note 3 |
| T1 Go to in an 800-paragraph Section 25, footnote in its last paragraph (`review-j3.spec.ts`, tall-chromium/tall-webkit.log) | wait 85/131 ms (pages), 52/81 ms (continuous); the marker in view after 20 frames and still in view, scrollTop unchanged, 2 s later |
| T2 the same, and the writer clicks into Section 2 and types at once (Playwright, within the wait) | the jump lands after the click: the next keys go to 25 and replace the selected marker (Chromium: "abc" in 2, later "xyz" in 25; WebKit: Section 2 already gone from view). Only inside the ~50-130 ms wait; see note 1 |
| J1b never-settling section, the writer wheels away (scrollTop 1516) meanwhile | when it settles the jump takes the view (26885) and focus |
| J1 a jump whose section never settles (synthetic: 25's slot 1 px taller every other frame), writer clicks into 2 and types | see note 1 |

## Notes for the merge and the owner (not rejection points)
1. **A waiting jump has no limit and is not given up when the writer acts elsewhere** (`src/app/useSectionScroll.ts:274-294`, `measure`). J1, both browsers: with Section 25's height made to change every frame (synthetic), Go to waits; the writer clicks into Section 2 and types " abc" (kept there); when the height settles, the jump lands at once: view to 25, focus to 25, the footnote marker selected, and the writer's next " xyz" replaces the marker (`marker: false` in stored content) and lands in Section 25. Real waits are 54 to 85 ms (J2), so a writer would hardly meet this; the same class already exists in SC-23's reveal (it waits for an editor with no limit). A small fix for the merge, if wanted: stop waiting for equal heights after a fixed number of frames (for example 30) and finish then.
   - Measured on a very tall section too (T1/T2): the wait stays at 52 to 131 ms and the marker stays in view, so with real sections a writer cannot reach the window by hand.
   - A stale action (`afterReveal` left set after its reveal is cancelled) would need the height to settle in the very frame the shell is gone (`measure` clears it whenever it finds no pending reveal); not established by a probe.
2. **Test gaps (each line doctored out, nothing went red):** the "kept action whose section was ready finishes now" line (`useSectionScroll.ts:270`; `docB.log`, sc-jumps + sc-panes 20 passed) and, SC-15's, the entering effect's `!reveal.pending()` guard (`:356`; `docC.log`, sc-jumps + sc-panes + sc-reveal 31 passed). Both cover narrow cases; no words at risk found.
3. **Not this card's, older than it:** after "Split section at cursor" from the command palette in the scrolling view, focus is on the page body, and the next letter typed goes nowhere (J3, both layouts, both browsers). The base tree without SC-15/16 does the same (`base-J3.log`).
4. Already known, not repeated: sc-reveal:287 / first-section reveal to 0, `p.order[0]` in `remove`, comments.spec:38.

## Housekeeping
- Besides copies/review-SC-16M I made sibling folders: review-SC-16M-patch (patch check), -base (the base commit), -only16 (base + SC-16.patch), and -docA, -docB, -docC (each holds ONE doctored line, see above). Nothing in them is for the merge; I deleted none of them.

## Not checked
- The Mac app. Internal `personalword://` links (they go through `selectEntry`, the same path as P9). The banner pictures were judged by the first reviewer.
