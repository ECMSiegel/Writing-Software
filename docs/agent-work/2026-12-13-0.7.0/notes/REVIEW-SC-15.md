# Review of SC-15 (T1067), copy review T1070 -- w2c-rev-f (Opus reviewer 0.7.0), 2026-12-17

Verdict: REJECT, for the notes and one test. The code does what the card's step 2 asks in both browsers. CLAIMED: nothing ran in the Mac app.

## Where everything is
- **Copy reviewed:** `/private/tmp/claude-501/s/206278529272/scratchpad/copies/SC-15`. Its `git diff` is byte-identical to `notes/patches/SC-15.patch`: src/App.tsx (+4/-1), src/app/useSectionScroll.ts (+12), new tests/sc-panes.spec.ts, and one test added each to tests/split-view.spec.ts and tests/my-third-pane.spec.ts. Every old test in those two files is unchanged.
- **My copy:** `copies/review-SC-15`, with the probe file `tests/review-sc15-probe.spec.ts`.
- **Logs:** `node_modules/.cache/personal-word-beta/v7/review-SC-15-logs/`.

## What the code does
- **Step 2.** App passes `openEntry` as the hook's `setActive`, through a stable callback.
  - So a caret move into another section, with a PDF beside, runs `select` on the split. `focusPane` never focuses a PDF pane, so `select` always replaces the entry pane.
  - The scroll pane keeps its key `"s:" + project.id`, so nothing remounts.
  - With no split it is the old `setActive`. `viewId` is never used.
- **Step 3.** An effect reveals the caret's section ("keep") whenever the mode turns "on": a pause ending, a project opening, or a return from Read, Comments, a fragment or a version.

## What I ran
- **Cheap checks.** `npx tsc -b` exits 0. RATCHET and GUARDS: 4 files, 35 passed. Strict type check of the three spec files: one error, `split-view.spec.ts(883,107)` TS6133, which already exists on the base copy (not this card's).
- **The worker's acceptance log** (e2e.log, 03:30) is older than the last edit of src/App.tsx (03:31:43, the hand restore after the doctored run). I reran the card's whole list on my copy, which is identical apart from the probe file (card-e2e.log): **82 passed, 8 skipped** (fragments-panel 4 and my-third-pane 4, both declared in BASELINE.md).
- **Fail-first on the base code with the final spec** (base-failfirst.log):
  - (a), (b) & (c), (d) & (e), (f) & (g) and (h) all fail.
  - (f) & (g) fails at the end of (g): the scroll comes back with Section 3 at +2192, not at the top.
  - The two new pause tests in split-view and my-third-pane pass on the base, as regression guards should.
- **WebKit** (`PW_BROWSER=webkit`, with "browser: webkit" from the identity test): sc-panes 5/5 pass (probe2.log).
- **Probes** (Chromium and WebKit, probe2.log):
  - **Q1, pages and continuous.** With a PDF beside, the caret moves 2, 4, 1, 3. Each time the split's saved entry pane names the caret's section, the writing pane's header names it, the PDF's DOM node is the same, and its scroll position is unchanged (1441 in Chromium, 1475 in WebKit).
    - An earlier 1190 to 1441 change happened while the PDF was still settling, with no input; the caret moves had nothing to do with it.
    - Four 700 px wheels write nothing to `personal-word.split.<id>`. Chromium wrote only `personal-word.tabs` during the wheel.
    - A sidebar click on Section 5 in continuous view leaves Section 5's top at +181. I infer this is the scroll range clamping, since Sections 5 and 6 are shorter than the view.
  - **Q2.** Beside a PDF with the caret in Section 4, wheel away, go to Projects and reopen: the PDF is still beside, and Section 4 is at the top.
  - **Q3.** Caret in Section 3, the view 400 px into it. Show a snapshot from History, go back and close the panel: Section 3's top lands at 0, not at -400 (finding 2).

## Findings: the work list for the repairer
1. **"How SC-15 and SC-10 meet" (notes/SC-15.md:17) is not true of SC-10.**
   - In the mode, SC-10's stale check reads `liveIds()` (every live body), not `split.panes`.
   - Once SC-15 makes the pane follow the caret, SC-10's case (a4) needs its precondition `expect(await pane(), ...).toEqual([ids[0]])` changed to `[ids[4]]` (SC-10's own notes say so).
   - **Done:** the section describes SC-10's real rule, and "For the merge" names the (a4) change and asks for sc-undo to be rerun after the merge.
2. **The card itself disagrees with the code, and the notes do not record it.**
   - The card's (h) asks to come back to Section 3 "at the same offset (R6)". Step 3, as built, reveals the section's top.
   - Test (h) scrolls Section 3 to the top first (tests/sc-panes.spec.ts:204), so it cannot tell the two apart. Q3 shows the difference: -400 before, 0 after.
   - Whether coming back from a version keeps the offset or goes to the top is a visible choice, so it is not mine to rule on.
   - **Done:** record it under "Card says / code says" for the coordinator to settle. Start (h) partway into Section 3 and assert whatever is ruled.
3. **The fail-first record is incomplete.**
   - The recorded run (fail-first.log, 03:24) used an earlier version of the spec (the final one is from 03:28).
   - The notes leave out (f) & (g), which fails on the base code at (g)'s return.
   - **Done:** paste the final spec's run on the base code, one line per case, and say that (f) alone (the side panels) already held. It is (g)'s return that fails.

## For the merge (not a rejection point)
- The `wasOn` effect's cleanup resets `wasOn`, so every run of that effect counts as entering the mode.
  - That is safe only while `revealSection`'s identity stays stable. Today it is: `useCallback([reveal])`, and `reveal` depends on `setActive`, which is now stable.
  - SC-16 changes `revealSection`'s signature but keeps the same deps. If any merge makes `setActive` or `revealSection` unstable, the view will jump to the caret's section on every render.
- Deleting the caret's section beside a PDF closes the PDF, and Undo does not reopen it (existing prune; seen in my SC-13 probe P10). Since SC-15 makes the pane always name the caret's section, every such deletion now closes the PDF. This could go to the owner.

## What I could not check
- Mac-only lines 10 and 18 (restarts) and the native app.
- Pictures: the card adds none.
