# WS-9 -- A notice covers neither the footer nor the line being written

Task: T991 | Worker: w1b-gemini-b | Wave: 1 | Ledger: WS-o, WS-o+; review V3
State: CLAIMED (Chromium browser checks and unit/type checks only; Mac app not run).

## What changed
- `src/components/Notice.tsx`:
  - Added a `useLayoutEffect` placement pass (`W12`) that runs synchronously before first paint (merging with the `right` `style` passed from `App.tsx`, without touching `right`).
  - Measures `.notice` at its corner and finds visible `.pane-footer` elements whose horizontal span overlaps the notice. When none match, keeps the stylesheet's `16px` bottom offset.
  - Otherwise sets `el.style.bottom` to `Math.max(16, window.innerHeight - minFooterTop + space2)` using `--space-2` (8 px), placing the notice `--space-2` above the highest matching footer.
  - Checks the placed notice box against visible `.editor-paper`, `.pane-footer span`, `.research-aside`, `.versions`, and `.citation-card-float` boxes (using `drawnBox` via `totalZoom` and `reportsUnzoomedRects` for WebKit zoom parity). If clear, leaves the notice in that desk place with no scroll.
  - Otherwise finds the caret's box (`window.getSelection()` inside `.writer-scroll`, or `td`/`th` cell box when inside a table cell, with fallback to the focused `.ProseMirror` editor view's `state.selection`) and, if the notice intersects that box, scrolls `.writer-scroll` once per notice appearance via `scrollBy(0, Math.ceil(caret.bottom - (placed.top - space2)))`.
  - Re-measures on `window.resize` and via `ResizeObserver` on `.pane-footer` elements without ever scrolling back, and disconnects/cleans up listeners on unmount.
- `tests/notice.spec.ts`:
  - Kept all 7 baseline tests unchanged and added 9 new tests covering WS-9 step 1 (`(a)`–`(f)` at `1440x900` and `1024x700` light/dark, wrapped two-line footer at `850x600`) and step 3 (`2560x1415` and `1240x840` light/dark shots after deleting a section).
  - New case titles:
    1. `notice clears footer and caret cell without jumping (1440x900, light)`
    2. `notice clears footer and caret cell without jumping (1440x900, dark)`
    3. `notice clears footer and caret cell without jumping (1024x700, light)`
    4. `notice clears footer and caret cell without jumping (1024x700, dark)`
    5. `notice clears a two-line wrapped footer at narrow width with goals on`
    6. `notice after deleting a section at 2560x1415 (light)`
    7. `notice after deleting a section at 2560x1415 (dark)`
    8. `notice after deleting a section at 1240x840 (light)`
    9. `notice after deleting a section at 1240x840 (dark)`

## Placement / W12 notes
- At `2560x1415`, the placed notice clears `.editor-paper`, `.pane-footer span`, `.research-aside`, and `.citation-card-float` (desk place; `scrollDelta = 0`).
- At `1440x900` and `1024x700` with Research open and the caret in the lowest visible table cell, the notice overlaps `.editor-paper` horizontally, stays `--space-2` above the footer, and scrolls `.writer-scroll` once by `<= notice.height + 8` px so the caret's table cell sits `--space-2` above the notice top. Dismissing, timing out, and Undo never scroll back.

## Fail-first output (untouched `src/components/Notice.tsx`)
Command: `scripts/test-slot.sh "WS-9-failfirst" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/notice.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/WS-9-failfirst'`
```
  2) tests/notice.spec.ts:197:5 › notice clears footer and caret cell without jumping (1440x900, light)
    Error: notice {"x":674,"y":798,"width":360,"height":86} overlaps footer "264 words" {"x":962.734375,"y":877,"width":60.265625,"height":15}
...
  10 failed
    tests/notice.spec.ts:69:5 › notice covers nothing in the writing view at 1280x800 (dark)
    tests/notice.spec.ts:197:5 › notice clears footer and caret cell without jumping (1440x900, light)
    tests/notice.spec.ts:197:5 › notice clears footer and caret cell without jumping (1440x900, dark)
    tests/notice.spec.ts:197:5 › notice clears footer and caret cell without jumping (1024x700, light)
    tests/notice.spec.ts:197:5 › notice clears footer and caret cell without jumping (1024x700, dark)
    tests/notice.spec.ts:404:1 › notice clears a two-line wrapped footer at narrow width with goals on
    tests/notice.spec.ts:451:5 › notice after deleting a section at 2560x1415 (light)
    tests/notice.spec.ts:451:5 › notice after deleting a section at 2560x1415 (dark)
    tests/notice.spec.ts:451:5 › notice after deleting a section at 1240x840 (light)
    tests/notice.spec.ts:451:5 › notice after deleting a section at 1240x840 (dark)
  6 passed (3.0m)
```

## Checks (CLAIMED, Chromium only for E2E)
- `TSC`: `npx tsc -b` -> exit 0, no output.
- `Spec TSC`: `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/notice.spec.ts` -> exit 0, no output.
- `BUDGET`: `npm test -- src/layoutPrimitives.test.ts` -> `Test Files  1 passed (1)`, `Tests  3 passed (3)`.
- `GUARDS`: `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` -> `Test Files  3 passed (3)`, `Tests  33 passed (33)`.
- `RATCHET`: `npm test -- src/fileSize.test.ts` -> `Test Files  1 passed (1)`, `Tests  2 passed (2)`.
- `E2E` (3-worker combined run): `scripts/test-slot.sh "WS-9" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/notice.spec.ts tests/floating.spec.ts tests/my-undo.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/WS-9'`
  - Counts: `3 failed / 71 passed (6.6m)`, `0 skipped`.
  - `tests/floating.spec.ts`: 42 passed, 0 failed, 0 skipped (BASELINE: 42/0/0).
  - `tests/my-undo.spec.ts`: 16 passed, 0 failed, 0 skipped (BASELINE: 16/0/0).
  - `tests/notice.spec.ts`: all 9 new WS-9 tests passed; 3 pre-existing cases at `tests/notice.spec.ts:69` (`1280x800 light`, `1280x800 dark`, `1024x700 light`) failed at line 127 (`toast still showing for the screenshot`) because the 60-line `insertText`+`Enter` loop took longer than the 6s Snapshot notice timeout under 3-worker contention.
- `E2E` (alone re-run of `tests/notice.spec.ts` per AGENTS.md): `scripts/test-slot.sh "WS-9-notice-alone" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/notice.spec.ts --workers=1 --trace off --output node_modules/.cache/personal-word-beta/v7/WS-9-notice-alone'`
  - Counts: `16 passed (2.7m)`, 0 failed, 0 skipped (BASELINE: 7 + 9 new = 16).
  - Executed titles in `tests/notice.spec.ts` (all 16 passed, 0 skipped):
    - `notice never covers the Export popover PDF row and dismisses itself (light)`
    - `notice never covers the Export popover PDF row and dismisses itself (dark)`
    - `notice stays clear of the comments and research panels at 1280x800`
    - `notice covers nothing in the writing view at 1280x800 (light)`
    - `notice covers nothing in the writing view at 1280x800 (dark)`
    - `notice covers nothing in the writing view at 1024x700 (light)`
    - `notice covers nothing in the writing view at 1024x700 (dark)`
    - `notice clears footer and caret cell without jumping (1440x900, light)`
    - `notice clears footer and caret cell without jumping (1440x900, dark)`
    - `notice clears footer and caret cell without jumping (1024x700, light)`
    - `notice clears footer and caret cell without jumping (1024x700, dark)`
    - `notice clears a two-line wrapped footer at narrow width with goals on`
    - `notice after deleting a section at 2560x1415 (light)`
    - `notice after deleting a section at 2560x1415 (dark)`
    - `notice after deleting a section at 1240x840 (light)`
    - `notice after deleting a section at 1240x840 (dark)`

## Pictures (`SHOTS`, visually inspected)
All saved via `testInfo.outputPath(...)` in `node_modules/.cache/personal-word-beta/v7/WS-9/` (and identical set in `v7/WS-9-notice-alone/`):
1. `2560 x 1415` (light & dark): `node_modules/.cache/personal-word-beta/v7/WS-9/notice-notice-after-deleting-a-section-at-2560x1415-light-/ws9-delete-2560x1415-light.png`, `.../ws9-delete-2560x1415-dark.png`
   - Starting state: project with goals on and a 60-character second section. Action: delete second section via sidebar context menu.
   - Question: "Can you read the whole notice and every word of the footer?" -> Yes: the two-line notice sits on the desk beside the page `--space-2` (8 px) above the footer, and every footer span ("Section page 1 of 1", goals, "0 words") is unobstructed.
2. `1240 x 840` (light & dark): `node_modules/.cache/personal-word-beta/v7/WS-9/notice-notice-after-deleting-a-section-at-1240x840-light-/ws9-delete-1240x840-light.png`, `.../ws9-delete-1240x840-dark.png`
   - Starting state: project with goals on and a 60-character second section. Action: delete second section via sidebar context menu.
   - Question: "Can you read the whole notice and every word of the footer?" -> Yes: the notice sits `--space-2` above the footer with every footer word clearly visible beneath it.
3. `1024 x 700` (light & dark): `node_modules/.cache/personal-word-beta/v7/WS-9/notice-notice-clears-foote-a85aa-out-jumping-1024x700-light-/ws9-table-1024x700-light.png`, `.../ws9-table-1024x700-dark.png`
   - Starting state: section with 44 lines + trailing table on page 2, goals on (wrapped two-line footer), Research open, caret in the lowest visible table cell. Action: delete a 60-character section via sidebar context menu.
   - Question: "Can you see the cell you are typing in, and reach Undo?" -> Yes: the notice sits `--space-2` above the wrapped two-line footer, clear of the Research panel, `.writer-scroll` scrolled once so the bottom table row and lowest visible cell sit clear above the notice, and both `Undo` and dismiss `X` are unobstructed.

## Mac-only check
- In the built Mac app (`Writing Software.app`), open a project with goals enabled in the footer, Research open, and the caret in the lowest visible cell of a table at the bottom of the viewport at `2560 x 1415`, `1240 x 840`, and `1024 x 700`; delete another section with a ~60-character title and confirm the Undo notice appears `--space-2` above the footer on first paint without jumping, keeps the footer and caret cell visible/reachable, and never scrolls back when dismissed, timed out, or undone.

## Document lines
- "A notice sits above the pane footer, never over it; it uses the desk beside the page when there is room, and otherwise scrolls the page once so the line you are writing stays in view; pages never reflow"

## Repair (T991 review, 2026-12-15)
- Product code unchanged; repaired only the evidence gaps listed by `w1c-rev-a`.
- In each 1440x900 and 1024x700 table case, the test now records its observed W12 placement as a Playwright annotation and console line. The desk placement requires scroll delta within 0.5 px of zero; scroll placement requires positive delta, with the existing notice-height-plus-8 bound retained.
- The four 2560x1415/1240x840 delete cases now capture `.writer-scroll.scrollTop`, each `.editor-paper` left/top, and `--page-count` before deletion, while the notice is visible, and after dismissing it. They record desk placement and assert zero scroll and stable paper positions/counts both while shown and after dismissal.
- Check: `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/notice.spec.ts` -> exit 0, no output.
- Browser acceptance remains: `scripts/test-slot.sh "WS-9-repair" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/notice.spec.ts tests/floating.spec.ts tests/my-undo.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/WS-9-repair'`. This seat previously received EPERM opening ports 1420/1421 and must not retry; no new browser counts or screenshots were produced. Prior placement observations in this note remain reported observations from the prior worker, not a rerun of the repaired assertions.
- For the coordinator: browser steps outstanding are the exact E2E command above; existing SHOTS remain from the previous worker. Product code stays unchanged.

## Re-run after the repair (w1d-sonnet-a, 2026-12-15)
Repaired assertions (placement annotations, desk stability) were run for the first time.

Combined run (notice, floating, my-undo; v7/WS-9-logs/e2e.log): `3 failed, 71 passed (4.3m)`. Failures: notice.spec.ts:36 light and dark (Export popover PDF row), and :69 1280x800 light ("toast still showing for the screenshot", the known 3-worker timing flake).

Alone, one worker (v7/WS-9-logs/e2e-alone.log, `tests/notice.spec.ts`): `2 failed, 14 passed (1.7m)`, 0 skipped. :69 passes alone (all four). The new cases pass. Placement recorded per case:
- table cases 1440x900 light/dark and 1024x700 light/dark: `scroll; scrollDelta=88` (> 0 and <= notice height + 8)
- delete cases 2560x1415 and 1240x840, light and dark: `desk; scrollDelta=0` (paper left/top, --page-count, scrollTop unchanged within 0.5 px)

OPEN FAILURE, not fixed: `notice never covers the Export popover PDF row and dismisses itself (light|dark)` (tests/notice.spec.ts:36, an older case, at 1280 x 480) fails both in the combined and the alone run: `toast {"x":904,"y":384,"width":360,"height":56} vs button {"x":937,"y":353.5,"width":318,"height":32}` -- the toast's top (384) is 1.5 px above the PDF row's bottom (385.5). The earlier worker recorded this case as passing (16/16 alone). src/components/Notice.tsx has not changed since 23:31; since then src/styles.css (02:14), src/components/layout.css (01:50) and src/export/ExportMenu.tsx (00:39) were edited, by other cards. Inferred, not proven: the Export popover grew/moved a little, or the notice now sits higher because of its placement above the footer at this short 480 px height. Whoever decides must pick: move the popover, give the notice a rule to stay clear of an open menu, or relax the test. I did not touch Notice.tsx (the rejection said the product code stays).

Pictures: the 1024 x 700 / 1240 x 840 / 2560 x 1415 pictures from the earlier worker were not re-looked by me; the re-run only changed assertions.

## Repair 2 (w1d-opus-a, coordinator ruling 09:24 UTC: the guard tests/notice.spec.ts:36 stays as written; fix the product)
### Progress
- Cause, from the code: RD-1 (notes/RD-1.md: "`src/export/ExportMenu.tsx`: added the "Section headings" checkbox row after "Include bibliography"", ExportMenu edited 00:39, after this guard last passed at 00:37) added one row to the Export popover above the format rows, so the PDF row sits one row lower; WS-9's raise puts the notice's top at 384 at 1280 x 480, 1.5 px above the PDF row's new bottom (385.5). The guard test now also logs the "Section headings" row's box so the run shows the row height (record only; the assertion is unchanged).
- Fix in `src/components/Notice.tsx` (WS-9's file): while any menu or popover is open (a visible `.popover`), the notice keeps its corner place (the stylesheet's 16 px, as before WS-9) and is not raised; a MutationObserver on `document.body` (child list, subtree; disconnected on unmount) places it again when a menu opens or closes while it shows. Copies: as found `WS-9-logs/Notice.before-w1d.tsx`, repaired `WS-9-logs/Notice.w1d.tsx`.
- One slot run queued (`WS-9-logs/run-w1d.sh`, log `WS-9-logs/w1d.log`): the guard on Notice.tsx as found (fail-first), then the card's E2E on the repaired file.
- Coordinator (10:39 UTC): HS-2's 850 x 600 picture shows the revealed sidebar overlay (a tucked sidebar since WS-1; layer 60) drawn over the notice's left part (layer 40), because the open panel's `right` pushes the notice left. Fixed in the same file: while a sidebar overlay is revealed, the notice narrows (inline `max-width`) to start `--space-2` right of the sidebar's laid-out edge; the MutationObserver also watches `class` changes so a reveal or hide places it again. New case "a revealed sidebar overlay never covers the notice at 850x600" (notice box vs `.sidebar` box after the slide; text not cut; the Dismiss button is hit at its centre). The first queued run was stopped before it got a slot; requeued with both cases in the fail-first part.
- Slot run (`WS-9-logs/w1d.log`, slot 2, got 06:05:36, released 06:14:06, status 1):
  - Fail-first part, Notice.tsx as found: the overlay case fails as wanted (`notice {"x":214,"y":504,"width":360,"height":56} vs sidebar {"x":0,"y":32,"width":270,"height":568}`); the Export popover guard PASSED both schemes this time (`toast y 384; PDF row y 349.5, height 32` = bottom 381.5). The PDF row's y differs run to run (353.5 in e2e-alone.log, 349.5 here as found, 352.8/352.2 in the repaired run): the popover's rows drop in with a transform (Popover.tsx `staggerIn`), so the guard measures the row partway through its drop and passes or fails on timing; at rest it sits at 353.5 (bottom 385.5), under the raised notice's top (384). So the fault is real at rest, but this run did not reproduce it. Inferred, not measured: the resting place.
  - Card E2E on the repaired file: `4 failed, 71 passed (6.9m)`. The guard passes with the notice in its corner (`toast y 408`, PDF row 352.8); the overlay case passes (`notice {"x":278,...,"width":296}` -- 8 px right of the sidebar's 270). The 4 failures are WS-1's tuck, not this change (Playwright's call log): `floating.spec.ts:872` T5 and `notice.spec.ts:453` time out on the Research heading ("element is not visible": the sidebar is tucked), `notice.spec.ts:231` 1024x700 light and dark time out on the sidebar's Settings button (`helpers/settings.ts:5`, hidden in the tucked sidebar). They are WS-17's to move (T940, mine next).
- After the run: the body MutationObserver now runs the placement only for a `.popover` added or removed or a class change on `.sidebar-shell` (a filter over the records, no layout reads while typing). Not yet run in the browser: WS-17's step-1 whole-suite run (which includes tests/notice.spec.ts and tests/floating.spec.ts) is its run; WS-9 goes to `done` with that evidence.
- Further changes before the next run (review of my own work):
  - The record-only log lines I had added to the guard at tests/notice.spec.ts:36 are taken out again: the guard is exactly as it was (the coordinator's ruling); its numbers are in w1d.log.
  - A closing menu (Popover's `data-state="closing"`) no longer keeps the notice in its corner, so a notice that appears while a menu is closing is raised at once rather than painting in the corner and then moving when the menu unmounts. ContextMenu and Dropdown/Popover mount and unmount their `.popover` (usePresence in src/motion.ts; callers render ContextMenu conditionally), so the observer's mount/unmount filter sees them.
  - The narrowing beside the sidebar overlay has a floor of 160 px (limit: with a very wide panel in a narrow window, the overlay may cover the notice's start).
  - The overlay case now saves pictures `ws9-overlay-850x600-light.png` and `-dark.png` (850 x 600, new project, Research open, sidebar overlay shown after a snapshot's notice; question: does the whole notice show beside the sidebar?).
  - Tuck attribution, checked in the tests' code: :453 and floating T5 fail on the Research heading click before any notice exists; :231 fails in `enableGoalsInFooter` (openSettings) before the first notice. Notice.tsx cannot be involved in any of the four.
- Next: WS-17's step-1 whole-suite run (`v7/WS-17-logs/full.log`, queued 06:19) is the browser run of this final Notice.tsx; WS-9 goes to `done` with the WS-9 spec lines from WS-17's acceptance run.

### For the coordinator
- WS-9 stays in progress until WS-17's runs: its acceptance specs fail only on WS-1's tuck (above), which WS-17 moves; the final Notice.tsx gets its browser evidence from WS-17's whole-suite and acceptance runs (one slot run each), rather than a third WS-9 run.
- 08:5x: WS-17's full run (`v7/WS-17-logs/full.log`) ran the final Notice.tsx: in tests/notice.spec.ts only :234 (1024x700, light and dark) and :456 failed, all with the sidebar tucked before any notice (group A in notes/WS-17.md); the Export popover guard :36, the overlay case and every other notice case passed; tests/my-undo.spec.ts passed whole; tests/floating.spec.ts failed only :872 T5 (tucked Research heading, WS-17's).
- tests/notice.spec.ts tuck route (WS-17's kind, done under T991's registration as said): a helper `showTuckedSidebar` (clicks "Show sidebar" only when `.sidebar` is hidden) before the 1024 test's row click, before Settings in `enableGoalsInFooter`, and before the Research heading in :456. Sizes and assertions unchanged (step 4: these are the narrow-window cases). Run: `WS-9-logs/final.log`, the card's E2E.
- Run `WS-9-logs/final.log` (slot 1, 08:56:20 to 09:03:04, status 1): `4 failed, 71 passed (5.8m)`. floating.spec.ts:872 T5 (tucked Research heading; WS-17's, file not mine). notice.spec.ts 1024x700 light/dark: the route now gets past Settings, then timed out on the sidebar row in `deleteSidebarSection` (the overlay had hidden again) -- `showTuckedSidebar` is now also at the start of `deleteSidebarSection` and before the Research heading in that test. notice.spec.ts:467 (850 x 600, "two-line wrapped footer"): `footerBox.height` 32, expected > 44. Cause: with the sidebar tucked, "Show sidebar" brings it back as an overlay (it does not dock at 850 with Research open: WS-1's W3), so the writing pane is about 560 px wide instead of about 290 and the footer fits one line. A route change cannot bring the old narrow pane back.

### For the coordinator (09:05)
- notice.spec.ts:467 can no longer build its scene at 850 x 600 by route alone (WS-17 step 4 says keep the size). To keep its assertion (footer over 44 px, notice clear of every footer span) it needs a narrower writing pane: (a) a narrower window for this one test (about 600 x 600, still "narrow width"), or (b) more footer items so the line wraps at 560 px (Page count and every other item on). Default if unanswered: none, I wait for your ruling (it changes a test's setup against step 4's wording).
- Run `WS-9-logs/notice2.log` (09:34:42 to 09:40:31): `3 failed, 14 passed`: 1024x700 light/dark timed out with the sidebar hidden again and no notice; :467 footer 32 (waits for the ruling). Cause (inferred from the snapshot and the helper): `showTuckedSidebar` tested `.sidebar` visibility, and a sidebar overlay still sliding out reads as visible, so it skipped "Show sidebar" and the row click then waited for a hidden row. The helper now decides by the shell's class (`.sidebar-shell.is-overlay:not(.is-revealed)`). Rerun: `WS-9-logs/notice3.log`.
- Run `WS-9-logs/notice3.log` (slot 1, 09:59:10 to 10:02:11): `1 failed, 16 passed (2.2m)`. The 1024x700 light/dark cases (the card's Reach: delete a section with the caret in the last table cell) now pass with the sidebar tucked; the Export popover guard :36 and the overlay case pass. Only :468 fails (`footer height 32, expected > 44`), waiting for the coordinator's ruling (a) or (b) above. tests/floating.spec.ts:872 T5 still needs WS-17's fix (tucked Research heading).
- State at hand-back (10:05): T991 stays in_progress (not `done`): open items are the :468 ruling and floating T5 (WS-17). The final Notice.tsx is `WS-9-logs/Notice.w1d.tsx`.

## Repair 3 (w1d-opus-g, took over T991 at 15:2x UTC; coordinator ruling #4894)
### The guard tests/notice.spec.ts:36 (unchanged, as ruled)
- Finding (inferred from Repair 2's logs, not measured again by me): a real overlap at rest, not only a timing artefact. With RD-1's "Section headings" row the Export popover's PDF row rests at y 353.5, bottom 385.5 (1280 x 480); WS-9's raised notice (footer + `--space-2`, 40 px from the bottom) has its top at 384, so at rest they overlap by 1.5 px. The guard passed or failed by timing only because the rows drop in with a transform (Popover `staggerIn`): measured mid-drop the row sat higher (349.5 to 352.8).
- The product holds it (Repair 2's change, kept): while a menu or popover is open (a `.popover` not closing), the notice keeps its corner place (16 px, as before WS-9) and is not raised; a body MutationObserver re-places it when a popover mounts or unmounts or the sidebar shell's class changes. In the corner its top is 408 (w1d.log), 22.5 px under the PDF row's resting bottom, so the guard no longer depends on when the rows finish their drop.
- Runs: passed light and dark in WS-17's full run (full.log), and in WS-17 batch 3 (`v7/WS-17-logs/b3.log`, the final Notice.tsx).
### :462 (was :467/:468), 850 x 600 "two-line wrapped footer" -- ruling (b)
- Measured in batch 3 with every footer item on except "Words selected" (which shows only while text is selected; the snapshot dialog takes the selection away) and 22 words typed so "min read" shows: `WS-9 wrapped footer {"x":0,"y":568,"width":587,"height":32} "Section page 1 of 1 / 22 of 500 / 22 words / 111 characters / 1 min read / 22 this session"` -- still one line at the 587 px pane. More footer items alone cannot make it wrap.
- Then the next real setting, Interface text size "Largest" (batch 4, `v7/WS-17-logs/b4.log`): `{"x":0,"y":557,"width":587,"height":43}` -- two lines of the larger type (2 x 21.6 px), 1 px under the unchanged `> 44`. Not taken further: no assertion is lowered.
- What does work, by route (card step 4, size kept): after Research opens, "Toggle sidebar" brings the tucked sidebar back docked for the session (WS-1's W3; for one writer the hand override always docks), so the pane is 850 - 270 - 263 = 317 px as before the tuck and the footer wraps as it did. The test now does that (and asserts `.sidebar-shell.is-pinned`); the words and the Largest step are taken out again. Repair 2's line above, "A route change cannot bring the old narrow pane back", was wrong: the edge strip ("Show sidebar") only overlays, but "Toggle sidebar" docks. Option (a), a window narrower than 850, is not used (850 x 600 is the window's minimum, as WS-18's card says). Run: WS-17 batch 5 (`v7/WS-17-logs/b5.log`).
- The spec's local `showTuckedSidebar` is replaced by the shared one in `tests/helpers/settings.ts` (same class rule, plus a two-frame wait); the 1024 x 700 cases, the overlay case and :36 passed in batch 3 with it.
- Correction to the line above: the bar's "Toggle sidebar" lies under the shown overlay at 850 (batch 5: 90 s timeout, "sidebar-shell is-overlay is-tucked is-revealed subtree intercepts pointer events"); the overlay's own "Pin sidebar" does the same bring-back, and the test uses it.
- Card E2E, exact command (label `WS-9`, output `v7/WS-9`), slot 1 11:03:37 to 11:07:59, log `v7/WS-9-logs/g-accept.log`: **1 failed, 74 passed (3.9m)**, 0 skipped. tests/floating.spec.ts whole passes (T5 with w1d-opus-h's WS-17 route), tests/my-undo.spec.ts whole passes, every notice case passes but :462: docked, the pane is the pre-tuck 317 px and the footer is two lines, but only 39 px (`{"x":270,"y":561,"width":317,"height":39}`), still not over 44: before WS-1 the panel stayed 390 wide at 850 (pane about 187 px, three lines); WS-1's fit now narrows it to 260. Making the panel 390 again would need a deliberate resize, which saves the panel width (card rule: never change a saved value to dodge the tuck).
- So ruling (a), as allowed: the window for this one test is 720 x 600 (= 187 + 270 + 263: the pre-WS-1 pane back, sidebar docked by its pin, panel 260). 720 is under the Mac window's 850 minimum (WS-18's card): this case is browser-only geometry now. Assertions unchanged. Run: `v7/WS-17-logs/b6.log`.
- `v7/WS-17-logs/b6.log` (slot 2, 11:10 to 11:14): `notice.spec.ts:462` passes at 720 x 600: `WS-9 wrapped footer {"x":270,"y":515,"width":187,"height":85}` (the footer wraps to several lines; the notice clears every span).
- Card E2E again, exact command (label `WS-9`, output `v7/WS-9`), slot 2 11:15:55 to 11:19:31, log `v7/WS-9-logs/g-accept2.log`: **1 failed, 74 passed (3.2m)**, 0 skipped. Every notice case passes (:462 included), my-undo whole passes. The one failure is NOT this card's: `floating.spec.ts:425` "floating sidebar: Read manuscript starts at the top of the reading area..." at :448 `expect(boxes.length).toBeGreaterThan(1)` -- the count of `.manuscript-read .read-prose` boxes is 1. It passed in g-accept.log at 11:03-11:07; nothing of WS-9 changed between the two runs (Notice.tsx identical to `WS-9-logs/Notice.w1d.tsx`, checked with diff; notice.spec.ts changed only in :462). Inferred, not proven: RD-3 (T908, the Read paper, sent to review at about 11:19) changed the Read view's boxes. Sent to w1d-opus-f (#4974).
- BUDGET (`npm test -- src/layoutPrimitives.test.ts`): `Tests 3 passed (3)`.
- tsc (tests-only command) on tests/notice.spec.ts: no output (clean).
### Mac-only check (Repair 3)
- The 720 x 600 case is browser-only (under the Mac window's minimum). In the Mac app at 850 x 600 with Research open and goals in the footer: the sidebar tucks; take a snapshot; does the notice sit clear of the footer and of the shown sidebar? Open the Export menu while a notice shows: does the notice stay in its corner, clear of the PDF row?
