# Check of the finished part of Wave 2 -- Writing Software 0.7.0
Run by the coordinator (the main session), 2026-12-16 from 08:36 to 09:35 EST. CLAIMED: Chromium, nothing here is the built Mac app. This is NOT the Wave 2 gate: the scrolling chain from SC-8 (T1013) on is held for the owner's answers, so nothing is committed.

## The tree
- HEAD `612f06e4` (Wave 1) plus the approved, uncommitted cards SC-4 to SC-7, SC-21, SC-21b, SC-22, KB-15 to KB-21, SB-8, WS-10b (T999 to T1012, T1042, T1043). KB-20 (one test file) was approved while the run was starting.
- `src/`, `tests/` and `src-tauri/src/` byte-identical before and after the full run (`tree-at-start.txt`). `git status --short docs` the same.
- Logs: `node_modules/.cache/personal-word-beta/v7/GATE-2a-logs/`.

## Results
| Check | Result | Wave 1 gate |
|---|---|---|
| TSC | exit 0 | exit 0 |
| UNIT `npm test` | 336 files passed, 2 skipped; 4374 passed, 3 expected fail, 3 skipped | 4280 / 3 / 3 |
| layoutPrimitives, nativeControls, testEvidence, productName, fileSize | 38 passed | passed |
| `src/layoutBudget.json`, `src/fileSizeBudget.json` | unchanged | |
| E2E full suite, 3 workers | 2683 passed, 2 failed, 244 skipped; 47.8 min | 2592 / 5 / 204 |

Per spec file against the Wave 1 run: none missing, none with fewer tests or more skips. 15 new spec files; the 40 extra skips are the three opt-in trial specs (`sc-trial-bodies` 30, `sc-trial-load` 9, `sc-trial-compose` 1).

## The two failures
- `sc-setting.spec.ts:35` (SC-4): failed 3 of 3 alone. An outdated test: it stores the scrolling view's `true` and looked for an editor named "Writing editor"; since SC-7 that value draws the scrolling view, whose editors carry their section's title. SC-7's card did not list this spec. Locator and one comment changed by the coordinator; 10 of 10 passed (`fix.log`); approved by `w2-rev-e`, who read it and did not rerun it.
- `hs2-spacing.spec.ts:5`: one box's right edge read 5.4 px off in the full run; 3 of 3 alone and 30 of 30 at three workers passed. Not repeatable; cause not traced.
The full suite was not run again after the test-only edit.

## Not run
CARGO (nothing under `src-tauri/` changed since 282 passed on 2026-12-16 00:40), the 122 pictures (`w07-baseline`, `w07-scenes`), the opt-in trial specs, anything in the Mac app. They belong to the Wave 2 gate.
