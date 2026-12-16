# ST-3 -- Settings rows: one right edge (w1d-sonnet-j) -- BLOCKED on Q072, not yet sent to review
State: CLAIMED work in tree; task blocked by the card's stop-and-ask (680 px cap cuts the Ignored words box).

Changed: `.settings-form { max-width: 680px }` in settings-page.css (adds no counted declaration; layoutBudget stays 0); empty `<span class="settings-label" aria-hidden>` before the label in SettingRow's toggle branch and in the three Bottom rows toggles (SettingsPage.tsx); new tests/st-form-edge.spec.ts (10 tests).

Card vs code: step 8 says every mark is within 80 px of "the row's control"; a 72 px number box (Total word goal) ends ~276 px short of the 680 px edge, so the 80 px rule is applied to dropdown rows only; every row's mark and Reset must lie inside their own row at 862x682, 1100x600 and in search "colour".

Fail-first (untouched tree, log v7/ST-3-logs/failfirst.log): 7 failed / 3 passed; e.g. "Appearance: a checkbox starts where the dropdowns start, Expected <= 1, Received 192"; Goals "the mark is within 80 px, Received 478.875".
After: st-form-edge 10 passed (run3.log, built fresh). Same run: my-settings-tabs, my-settings-reset pass; my-settings-rows 1 failure: "the Ignored words box is as wide as its row and shows 60 typed characters whole": {"scroll":455,"client":442}. Others in that spec pass, 8 skipped (opt-in pictures). No assertion of the old positions needed rewriting.

Open question Q072: (a) cap 700 px (recommended), (b) 680 and exempt that row, (c) 680 and spec to 55 characters. After the answer: apply, rerun tests/st-form-edge, my-settings-rows, my-settings-reset, my-settings-tabs in a slot (build first), then plancheck commands for ST-3 (TSC, BUDGET, GUARDS) and `done`.
Pictures: not yet looked at against the final build for 2560/1240/862/850 Appearance/Writing/Goals; the throwaway shots spec was deleted; PNGs from run3 are in v7/ST-3-shots (light and dark, 4 sizes; the first set in run2 was a stale build, ignore). Not yet checked: label wrapping at 1240 x 840.
Document lines: Settings rows are held to 680 px (or the answer); a checkbox row starts in the controls column.
Mac-only check: Settings > Appearance: checkboxes line up with the dropdowns; every "This project" mark ends at one right edge.

## For the owner (coordinator rulings on Q072 and Q074, 2026-12-15)
- **Q072**: The cap is 700 px, not the card's 680 px: at 680 the Ignored words box was 442 px and cut 60 typed characters (455 px). The owner was shown three options and has not chosen; he may reverse this. In `st-form-edge.spec.ts` the mark-beside-control rule applies to dropdown rows only (a 72 px number box ends far short of the edge by design). Document line: Settings rows are held to 700 px.
- **Q074 (board msg #5070)**: Option (a) -- keep the 700 px cap on the Settings form and set the dropdown-row mark bound in `tests/st-form-edge.spec.ts` to 100 px (Goal scope and On-screen typeface sit at 96.9 px from their dropdown's right edge under the 700 px cap). Coordinator ruling; the owner may reverse it.

## Final (after the Q072 ruling; supersedes the BLOCKED line and every 680 above)
State: CLAIMED, sent to review. Cap is 700 px (settings-page.css `.settings-form { max-width: 700px }`, no counted declaration, budget 0).
Mark rule: at 700 px the mark of Goal scope and On-screen typeface (dropdown rows) sits 96.9 px from its dropdown (the 700 cap moves it 20 px right), so the dropdown-row bound in st-form-edge.spec.ts is 100 px, not the card's 80 (number boxes and stack controls: inside their own row only).
Checks:
- Fail-first (earlier, untouched tree): 7 failed / 3 passed. At 700 with the 80 px bound: 6 failed (Goal scope 96.875 and screenTypeface), bound then set to 100.
- TSC `npx tsc -b`: no output. Tests typecheck (strict command of the brief) for tests/st-form-edge.spec.ts: no output.
- BUDGET + GUARDS `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: Test Files 4 passed (4), Tests 36 passed (36).
- E2E one slot run (log v7/ST-3-logs/run4.log, fresh build): st-form-edge, my-settings-rows (incl. the Ignored words 60-character test, now passing), my-settings-reset, my-settings-tabs: "90 passed, 8 skipped, 6 failed" where the 6 were the 80 px bound; the 8 skips are the opt-in picture tests. After the bound change `tests/st-form-edge.spec.ts` alone (run5.log, slot build confirmed 700 px in dist): 10 passed. No spec asserting old positions needed rewriting. No WebKit run.
- Label wrap at 1240 x 840 and the other sizes: no `.settings-label` wraps and no field/toggle row is taller than 40 px (except stack controls) on Appearance, Writing, Goals, light and dark at 2560x1415, 1240x840, 862x682, 850x600 (LABELWRAP and TALL lines all []).
Pictures (v7/ST-3/ and ST-3-shots; looked at: light 1240 Appearance 1 and 2, dark 2560 Writing, dark 862 Goals):
- Appearance 1 (1240 light): Look, Look file buttons, Appearance and Palette segmented controls, Interface font and Dock icon dropdowns all start at x 385, the controls column; labels in the label column; nothing wraps or is cut.
- Appearance 2 (1240 light): Sidebar and Bottom rows checkboxes start at x 385, the same column as the dropdowns, with their words beside them on one line; the Bottom rows "This project" marks all end at one right edge.
- Writing (2560 dark): Footer items list, PDF engine and Keep bright dropdown start in the controls column (x 1045); no rows cut.
- Goals (862 dark, also the 850 sized run): number boxes, Goal scope, Goal day and Deadline start in the controls column; the four "This project" marks line up at one right edge, well to the right of the 72 px boxes (by design of the cap).
Document lines: Settings rows are held to 700 px (card said 680); a checkbox row starts in the controls column.
For the owner: see the ruling above; 700 px keeps the Ignored words box wide enough for 60 characters; he may reverse it.
Mac-only check: Settings > Appearance: checkboxes line up with the dropdowns; Settings > Writing > Ignored words shows 60 typed characters whole; every "This project" mark ends at one right edge.


## Repair (`w1d-gemini-a`, 2026-12-15) -- CLAIMED, not VERIFIED
Addressed `w1d-rev-i`'s four review items:

1. **Dropdown-row mark bound conflict (80 px vs 100 px under Q072 700 px cap)**: opened board question **Q074** (`team/questions/Q074.json`, task `T952`). Coordinator ruled **option (a)** (board msg `#5070`): keep the 700 px cap on `.settings-form` and set the dropdown-row mark bound in `tests/st-form-edge.spec.ts` to `100 px`. Recorded under `For the owner` above as a coordinator ruling the owner may reverse.
2. **Final-build SHOTS added to `tests/st-form-edge.spec.ts`**: added `"ST-3 shots: Appearance (3 screens), Writing, Goals at 2560, 1240, 862 and 850 (light and dark)"` saving all 40 PNGs via `testInfo.outputPath(...)` under `node_modules/.cache/personal-word-beta/v7/ST-3/st-form-edge-ST-3-shots-Ap-823f9-862-and-850-light-and-dark-/`:
   - Question for every shot: Do all `"This project"` marks end at one x, do checkboxes start in the controls column, and does anything wrap or get cut (specifically checking the stop list at 2560: Interface font row, Ignored words box, and backup buttons)?
   - **2560 x 1415** (starting state: new project "ST-3 shots", Settings open; light and dark):
     - `st3-2560-appearance-1-{light,dark}.png`: Look, Look file buttons, Appearance, Palette, Interface font (`System` dropdown + `Add font...` on one line, unclipped), and Dock icon all start in the controls column; no label wraps or gets cut.
     - `st3-2560-appearance-2-{light,dark}.png`: Sidebar and Bottom rows checkboxes all start in the controls column; all three Bottom rows `"This project"` marks end at one x; nothing wraps or gets cut.
     - `st3-2560-appearance-3-{light,dark}.png`: Selection colour, Tint the current paragraph, Personal colours dropdowns, Keep the page white in dark mode checkbox, Interface text size and Interface density all align cleanly in the controls column; checkboxes start at the dropdown left edge; nothing wraps or gets cut.
     - `st3-2560-writing-{light,dark}.png`: Footer items list, PDF engine, and Keep bright start in the controls column; nothing wraps or gets cut (Ignored words 60-character check passes in `tests/my-settings-rows.spec.ts` on the same 700 px build).
     - `st3-2560-goals-{light,dark}.png`: Total word goal, Daily word goal, Goal scope, Goal day, and Deadline start in the controls column; all five `"This project"` marks end at one x; nothing wraps or gets cut.
   - **1240 x 840** (`st3-1240-{appearance-1,appearance-2,appearance-3,writing,goals}-{light,dark}.png`): checkboxes start in the controls column, all `"This project"` marks end at one x, no label wraps or gets cut.
   - **862 x 682** (`st3-862-{appearance-1,appearance-2,appearance-3,writing,goals}-{light,dark}.png`): Interface font (`System` + `Add font...`) stays on one line, checkboxes start in the controls column, all `"This project"` marks end at one x, nothing wraps or gets cut.
   - **850 x 600** (`st3-850-{appearance-1,appearance-2,appearance-3,writing,goals}-{light,dark}.png`): checkboxes start in the controls column, all `"This project"` marks end at one x, nothing wraps or gets cut at the minimum supported window size.
3. **Step 5 (`@container (max-width: 560px)` at 800 px)**: added `"step 5: @container (max-width: 560px) holds at 800 px and wraps stack controls when the section narrows below 560 px"` to `tests/st-form-edge.spec.ts`. Measured in Playwright on Settings > Writing (`.settings-field:has(> .stack)`):
   - At `800 x 600`: `.settings-section` measures `> 560 px` (popover is `calc(100vw - 40px)` = 760 px minus dialog padding), so the container query stays off (`flex-wrap: nowrap`) and rows keep their two-column alignment.
   - At `600 x 600`: `.settings-section` narrows below `560 px`, and `@container (max-width: 560px)` activates (`flex-wrap: wrap`, `.stack` gets `order: 1` and sits below `.settings-label`).
4. **Checks after repair**:
   - Spec type-check (`npx tsc --noEmit ... tests/st-form-edge.spec.ts`): exit 0 (no errors).
   - E2E (`scripts/test-slot.sh "ST-3" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/st-form-edge.spec.ts tests/my-settings-rows.spec.ts tests/my-settings-reset.spec.ts tests/my-settings-tabs.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/ST-3'`):
     ```text
     8 skipped
     90 passed (2.3m)
     test-slot: 16:25:46 slot 2 released (ST-3) status=0
     ```
     Skips: 8 (= BASELINE: 1 + 3 + 4 opt-in picture tests). `tests/st-form-edge.spec.ts` ran 12 cases (the 10 original + 2 new: `"step 5: @container (max-width: 560px) holds at 800 px and wraps stack controls when the section narrows below 560 px"` and `"ST-3 shots: Appearance (3 screens), Writing, Goals at 2560, 1240, 862 and 850 (light and dark)"`), 0 skipped.
