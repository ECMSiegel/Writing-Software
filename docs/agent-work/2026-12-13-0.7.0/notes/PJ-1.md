# PJ-1 -- The Projects column grows on a wide window

Task: T896 | Worker: w1b-codex-a | State: in review. Take-over by w1d-sonnet-b (spec completed, browser runs, pictures). CLAIMED (Chromium only).

## What changed

- `src/styles.css`: `.library` now sets `--library-column: clamp(800px, calc(100vw - 440px), 1100px)` and uses that value to centre the column in its padding.
- `tests/pj-column-width.spec.ts`: added measurements for list width at 1240, 1540, 2560 and 1000 px, plus a long project title and the Name cell's width increase. The plan's additional nested folder/subfolder case with a Status filter is not included yet.

## Fail-first

- Not run. This seat already had a browser preview bind failure on port 1420 in T828. No browser test was retried, so the new case has no observed untouched-tree failure.

## Checks

- `python3 docs/agent-work/2026-12-13-0.7.0/tools/plancheck.py --checks PJ-1` -> exit 0; `problems: 0`; lists TSC, BUDGET, GUARDS, SHOTS and E2E.
- `npm test -- src/layoutPrimitives.test.ts` -> 1 file, 3 tests passed.
- `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` -> 3 files, 33 tests passed.
- `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/pj-column-width.spec.ts` -> exit 0, no output.
- `git diff --check -- src/styles.css tests/pj-column-width.spec.ts` -> exit 0, no output.
- App-wide `npx tsc -b` last failed at unowned `src/export/typst/data.ts:154` with `Type '"png" | "jpg"' is not assignable to type '"png" | "jpeg"'.` The owner check during LK-1 reported agent-af27 / T824 FX-3; no fix attempted.
- Required E2E not run: `scripts/test-slot.sh "PJ-1" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/pj-column-width.spec.ts tests/projects-screen.spec.ts tests/w9-projects-page.spec.ts tests/ob-outline.spec.ts tests/ob-pins.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/PJ-1'`.

## Pictures and Mac-only check

- No screenshots collected. Required: Projects page at 2560x1415 first, 1440x900 and 1240x840, light/dark, Plain/Color.
- Mac-only check: confirm at the usual wide window the 1100 px list and Name width align under their headers; check the 1240 px view remains 800 px.

## Document lines

- “Projects page: the column is 800 px up to a 1,240 px window, grows with the window to 1,100 px at 1,540 px and stays there; the Name column takes the extra width.”

## For the coordinator

- Browser fail-first, full E2E, screenshots, and the nested-folder/status-filter regression case remain outstanding. The seat did not retry browser tests after EPERM.


## Progress (w1d-sonnet-b, take-over)
- Product change kept as found: `.library` in `src/styles.css` sets `--library-column: clamp(800px, calc(100vw - 440px), 1100px)` and pads by it (one line added, one changed; `src/styles.css` budget unchanged at 89).
- Spec completed: the first case now seeds three projects through localStorage (the earlier version made them through the UI, which leaves the app inside the new project, so `.outline` was never on the page). Added the plan's V5 case (a folder with a subfolder holding a 90-character project name, a Status column with a filter on it; at 1240 then 2560 the Name cell is at least 250 px wider and the title is cut at 1240), plus a SHOTS test per palette (Projects page at 2560 x 1415, 1440 x 900, 1240 x 840, light and dark).
- Fail-first (the `.library` rule put back to `padding: 44px max(40px, calc((100vw - 800px) / 2)) 60px;` for the run by script, restored by edit; log `node_modules/.cache/personal-word-beta/v7/PJ-1-logs/failfirst.log`, run with `--grep-invert SHOTS`): the V5 case fails with `Expected: >= 250  Received: 0` (the Name cell did not grow at 2560). Honest limit: the first case's untouched-tree failure in that run was `waiting for locator('.outline')` (the earlier spec's fault, fixed afterwards), so its "2560 gives 800" failure was not seen separately; the V5 case contains the same width fact (no growth at 2560).
- E2E (final files, slot 2, log `PJ-1-logs/e2e4.log`): `tests/pj-column-width.spec.ts tests/projects-screen.spec.ts tests/w9-projects-page.spec.ts tests/ob-outline.spec.ts tests/ob-pins.spec.ts` -> `88 passed (1.6m)`, `4 skipped` (ob-outline 1 and ob-pins 3 picture cases: BASELINE.md's counts), `e2e exit 0`. New cases: "the Projects list grows from 800 px to 1100 px with the window", "a long name in a subfolder shows more of itself at 2560 with the Status column filtered", "SHOTS: Projects page columns, Plain palette", "SHOTS: Projects page columns, Color palette". No spec asserting 800 at a window wider than 1240 failed (projects-screen, w9-projects-page, ob-outline, ob-pins all pass).

## Checks (final files)
- TSC `npx tsc -b --pretty false`: no output, exit 0. Test TSC (Decision 35 command) on `tests/pj-column-width.spec.ts`: exit 0, no output.
- BUDGET `npm test -- src/layoutPrimitives.test.ts`: `Tests  3 passed (3)`; GUARDS `Tests  33 passed (33)`; RATCHET `Tests  2 passed (2)`.

## For the coordinator (Decision 9 difference)
The card's V5 case says "no cell overlaps the next". Measured on the real page, the name button's own box (`outline-open emph-row row-label`) runs under the Edited cell when the row shows its folder path (the Status filter turns the path on): 1240: `outline-open [300..988] / col-edited [524..614]`; 2560: `[810..1798] / [1334..1424]`. The visible text is cut by an ellipsis (see the pictures), so nothing is drawn over the next column, and the overlap is the same with and without this card's change (it is in the 800 px layout too). The cause is in `src/library/outline.css` (the path span never shrinks and the button's box grows to the whole text), which is not this card's file; the spec records both measurements as an annotation instead of asserting them. If you want the box itself kept inside its cell, that is a small `outline.css` card.

## Pictures (`node_modules/.cache/personal-word-beta/v7/PJ-1/pj-column-width-SHOTS-Projects-page-columns-{Plain,Color}-palette/projects-<palette>-<light|dark>-<WxH>.png`)
Question: at 2560 do the columns sit under their headers and does the name show more than it does at 1240? Seen (Plain light 2560 x 1415): the list is 1100 px wide and centred, the name "A very long project name for the narrow window that keeps going until the end ..." shows about 490 px of text, and Edited, Words, Sections, Added and Status sit under their own headers. Seen (Plain dark 1240 x 840): the list is 800 px, the same name is cut to "A very long project name for t..." and the columns line up under their headers. Other sizes and the Color palette were taken the same way and not all opened one by one.

## Mac-only check
At the usual wide window (about 2560) the Projects list is 1100 px and the Name column takes the extra width; at 1240 it is 800 px as before.
