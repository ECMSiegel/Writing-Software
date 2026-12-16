# WS-5 -- The footer's page number follows the page in the middle of the view

Task T980, worker w1d-opus-r (Opus; the card was written for Sonnet). Ledger row WS-i, default W8. State: CLAIMED (Chromium only; not seen in the Mac app).

## What changed
- `src/editor/currentPage.ts` (new): `pageAtMiddle(offset, viewHeight, pitch, total)` = `clamp(floor((offset + viewHeight / 2) / pitch) + 1, 1, total)` (a total of 0 still reads 1). A point in the gap between sheets counts as the page above (W8).
- `src/editor/currentPage.test.ts` (new): 5 cases -- top of the document (and a view above the first sheet), page 2 under the middle while page 1 still shows, a point in the gap reads the page above, never past the last page, one page always reads 1.
- `src/editor/usePaneScale.ts`, the current-page effect: the `pitch / 3` formula is replaced by `pageAtMiddle(offset, scroller.clientHeight, pitch, sheets)`. The reading also runs once when the effect starts and on a `ResizeObserver` of the pane's `.writer-scroll`, so the number is right before any scroll. `sheets` joined the effect's dependencies (it is the total). The "only scrollers that hold this Writer's pages" check on the scroll listener is unchanged (step 4). Display only: nothing is saved (Decision 17).
- `tests/ws-footer-page.spec.ts` (new), 4 cases, each scrolling `.writer-scroll` so its middle lands a few px inside a drawn `.page-sheet` (measured from the sheets, not from the formula under test, and re-measured two frames later):
  1. `1240 x 840: the footer names the page under the middle of the view, at 100% and at 150%`: page 2 sheet 8 px under the middle with page 1 still in view reads "Section page 2 of 3"; page 1's sheet 8 px above its foot reads "1 of 3"; the end reads "3 of 3"; the same three at zoom 150.
  2. `a table that runs from page 1 onto page 2: its rows on page 2 under the middle read page 2` (the review scene "Footer page number"; the test first checks that the table has rows on page 1 and on page 2).
  3. `a fitted pane (1440 x 900 with Research): the same three readings` (the test checks that the page is drawn under 0.995 of its zoom first).
  4. `2560 x 1415: page 2 under the middle reads page 2 (picture)`.
- `src/editor/WriterShell.tsx`: registered on the task but not touched (the card calls it a stale path).

## Card says / code says (Decision 9)
- Card step 1: "Run it: the first case fails (reads 1)". On the untouched tree the first case (1240 x 840, 100%) **passed**. The reason: there the scroll area is 696 px tall, so the new rule's point (348 px down) sits almost exactly where the old rule's `pitch / 3` (about 360 px) put it. The two rules differ by a few px at that one size. The bug shows wherever the view is taller or the page is drawn smaller: on the untouched tree the 2560 x 1415 case read "Section page 1 of 3" (view 1271 px) and the fitted 1440 x 900 pane read "1 of 3" (view 756 px). So it is reproduced, though not by the case the card named. I did not tell the coordinator by `msg`: nothing on the card changes because of this.
- On the untouched tree the 150% half of case 1 read "3 of 3" where "2 of 3" was expected. Part of that was the spec's own race: FX-11 holds the view's place for 8 frames after a zoom change and scrolled back over my scroll. Since then the spec waits (`settle`) after the zoom change, and `middleAt` re-measures two frames after scrolling and asserts the middle is within 2 px of where it asked. I did not re-run the final spec against the untouched tree. Its fail-first evidence is the 2560 and fitted-pane failures below, which these two changes only make stricter.

## Fail-first (untouched `usePaneScale.ts`, first spec draft with the final content sizes)
Log: `node_modules/.cache/personal-word-beta/v7/WS-5-logs/failfirst-2.log` (an earlier run, `failfirst.log`, failed only because `dense(30)` made 4 pages; content cut to `dense(22)`).
```
  ✘  1 tests/ws-footer-page.spec.ts:55:1 › 1240 x 840: the footer names the page under the middle of the view, at 100% and at 150% (7.1s)
  ✓  2 tests/ws-footer-page.spec.ts:65:1 › a table that runs from page 1 onto page 2: its rows on page 2 under the middle read page 2 (1.4s)
  ✘  3 tests/ws-footer-page.spec.ts:92:1 › a fitted pane (1440 x 900 with Research): the same three readings (6.8s)
  ✘  4 tests/ws-footer-page.spec.ts:106:1 › 2560 x 1415: page 2 under the middle reads page 2 (picture) (6.5s)
    Error: 1240-150: page 2 under the middle (view 696 px)
    Expected: "Section page 2 of 3"
    Received: "Section page 3 of 3"
    Error: 1440-research: page 2 under the middle (view 756 px)
    Expected: "Section page 2 of 3"
    Received: "Section page 1 of 3"
    Error: page 2 under the middle (view 1271 px)
    Expected: "Section page 2 of 3"
    Received: "Section page 1 of 3"
  3 failed
  1 passed (26.0s)
```
The table case passed on the untouched tree at 1240 x 840 for the same reason as the first case (the two rules nearly agree at that view height). It is kept as the review scene the card asks for.

## Checks (`plancheck.py --checks WS-5`)
1. TSC `npx tsc -b`: exit 0, no output.
2. RATCHET `npm test -- src/fileSize.test.ts`: `Test Files 1 passed (1)`, `Tests 2 passed (2)`.
3. UNIT `npm test -- src/editor/currentPage.test.ts`: `Test Files 1 passed (1)`, `Tests 5 passed (5)`, 0 skipped. New file; its 5 case titles are listed above.
4. E2E `scripts/test-slot.sh "WS-5" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/ws-footer-page.spec.ts tests/split-view.spec.ts tests/my-page-footer.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/WS-5'`. Log: `node_modules/.cache/personal-word-beta/v7/WS-5-logs/e2e-1.log`.
   ```
   Running 36 tests using 3 workers
   ...
     36 passed (1.7m)
   test-slot: 19:26:03 slot 1 released (WS-5) status=0
   ```
   - `tests/ws-footer-page.spec.ts`: 4 executed (new spec, all 4 titles above in the run), 0 skipped.
   - `tests/my-page-footer.spec.ts`: 1 executed, 0 skipped (BASELINE 1/0).
   - `tests/split-view.spec.ts`: 31 executed, 0 skipped. BASELINE lists 27 with 0 skipped; the extra 4 are the KB-13 picture cases added since. Among them, `the footer page status follows the focused pane at once` and `each pane has its own footer with its own page status and word count` passed.
- Spec type check (`npx tsc --noEmit ... tests/ws-footer-page.spec.ts`): exit 0, no output.

## Pictures (SHOTS: light, page 2 under the middle)
- `node_modules/.cache/personal-word-beta/v7/WS-5/ws-footer-page-2560-x-1415-eb237-iddle-reads-page-2-picture-/ws5-page2-middle-2560.png`. Window 2560 x 1415, new project "Footer wide", 22 paragraphs (3 pages), Page view at 100%, scrolled so the middle of the view sits 8 px inside page 2. Question: "Which page does the footer name, and is it the one under the middle?" Answer (looked at): the footer reads "Section page 2 of 3"; page 1's foot (number 1) fills the top half of the view and page 2 the lower half.
- `node_modules/.cache/personal-word-beta/v7/WS-5/ws-footer-page-1240-x-840--a575e-the-view-at-100-and-at-150-/ws5-page2-middle-1240-100.png`. Window 1240 x 840, same set-up and question. The run asserts the footer reads "Section page 2 of 3".

## For the owner / coordinator
- Nothing to decide. W8 was applied as the card's default.

## Mac-only check
- In the Mac app, open a section three pages long in Page view and scroll slowly. The footer should read "Section page 2 of 3" as soon as page 2 crosses the middle of the window, while page 1's foot is still showing. Do it in a wide window and in a short one. This is R1's second suspect (U4): the Mac app scrolling the document rather than `.writer-scroll`. If the number never changes there, that suspect is the cause.

## Document lines
- "The footer's page number is the page in the middle of the view."
