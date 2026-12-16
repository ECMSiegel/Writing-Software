# Wave 1 gate -- Writing Software 0.7.0 (Decision 11)
Run by the coordinator (the main session), 2026-12-16 from 00:40 to 03:35 EST. Status words: CLAIMED (browser tests in Chromium, some specs also in headless WebKit; nothing here is the built Mac app).

## The tree the gate ran on
- `git rev-parse HEAD`: `c6fe4457` (Wave 0; nothing committed during the wave).
- All Wave 1 cards approved (T822 to T998, T1033 to T1041); no card claimed or in progress.
- The full browser run started at 02:05:29 on the final product code. No file under `src/` or `src-tauri/` changed during or after it. Afterwards only test files changed: the three specs of GATE-1b, and `tests/helpers/galleryStates.ts`, `tests/w07-baseline.spec.ts`, `tests/w07-scenes.spec.ts` (below).
- Logs: `node_modules/.cache/personal-word-beta/v7/GATE-1-logs/`.

## Results
| Check | Result | Baseline (BASELINE.md) |
|---|---|---|
| TSC `npx tsc -b` | exit 0 (`tsc.log`) | exit 0 |
| UNIT `npm test` | 332 files passed, 2 skipped; 4280 passed, 3 expected fail, 3 skipped (4286); exit 0 (`unit.log`) | 4063 / 3 / 1 |
| BUDGET, GUARDS, RATCHET, PINNED (six files together) | 50 passed (`guards.log`); 50 passed again after the last test edit (printed, no log kept) | 3 + 33 + 2 + 12 = 50 |
| `src/layoutBudget.json` | `research.css` 53 to 52; the new `overflow-tip.css` listed at 0; nothing raised | |
| PINNED snapshot diff | exactly FX-9's: 2 lines out, 2 in (endnotes bookmark gone, footer fields) | clean |
| CARGO | 282 passed, 0 failed, 3 ignored (`cargo-early.log`, run 00:40; nothing under `src-tauri/` changed since) | 276 passed, 2 ignored |
| E2E full suite, 3 workers, output `v7/GATE-1-full` | 2801 tests, 349 spec files: 2592 passed, 5 failed, 204 skipped; 46.4 min (`full.log`). `git status --short docs` the same before and after | 1832 tests, 230 files: 1627 passed, 4 failed, 201 skipped |
| `w07-baseline` (72 pictures), `v7/GATE-1-baseline` | 1 passed after the test repair below (`w07-baseline.log`) | 1 passed |
| `w07-scenes` (50 pictures), `v7/GATE-1-scenes` | 1 passed after the test repair below (`scenes.log`) | 1 passed |

Compared file by file with BASELINE.md: no spec file is missing, none has fewer tests, none has a different number of skips. 119 spec files are new (772 tests). The three extra skips are opt-in specs: `sc-trial-scale` (2) and `w07-scenes` (1). `pages-zoom:303` prints two crosses for its two marked expected failures (FX-11 cause (a)); Playwright counts them as passed.

## The five failures of the full run
Rerun alone, `--workers=1 --repeat-each=3` (`rerun.log`):
- `drop-target:123`: 3 of 3 passed alone. A known flake in BASELINE.md (90 s wait for the file chooser under load).
- `my-focus:370` (2560 x 1415, light): all 12 runs of its four cases passed alone. Failed once under load; cause not traced.
- `writing-aids:291`, `ws-work-column:160`, `st-form-edge:73`: failed 3 of 3 alone. All three were the tests, not the app: card T1041, `notes/GATE-1b.md`, approved by `w1d-rev-p`, 39 passed on its own fresh build. (The card's description on the board names MN-3 for the second; that was a first guess. The measured cause is in the notes: the mark narrows from "Unsaved edits" to "Saved" under an open popover.)
- The full suite was not run again after these test-only edits; the three whole specs were.

## The picture specs
First run (`w07.log`): `w07-scenes` failed six pictures and `w07-baseline` hung on its second one, all at 850 x 600, because WS-1 tucks the sidebar there and these opt-in specs (skipped in the full suite) had not been updated by WS-17. They now call WS-17's `showTuckedSidebar` before each step inside the sidebar, and `w07-baseline` has the same 20 s limit per wait as `w07-scenes`. The stuck run was stopped by the coordinator.
None of the 122 pictures is byte-identical to its Wave 0 picture, as expected of this wave. The coordinator looked at four (editor 2560 light, split view 850 light, Research source 1240 dark, Research at 850 light) and saw no fault; the full comparison is FIN-4's. For FIN-4: in `cs2-*-850x600` the sidebar overlay is still open in the picture, because the mouse rests on it. "Show sidebar" brings the sidebar back (docked where it fits), so the 850 x 600 pictures may show a sidebar that a writer would find tucked by default; a sidebar difference from Wave 0 at that size is not by itself a regression. `w1d-rev-p` approved these edits from the diff, without opening the pictures.

## Open, for the owner's hand test
Nothing in this wave has run in the Mac app. The owner's items and hand tests are in HANDOFF.md.

## Verdict
The Wave 1 gate PASSES (CLAIMED). One local commit follows (named paths only, not pushed).
