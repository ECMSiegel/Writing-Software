# GATE-1 -- the Wave 1 gate (PLAN.md Decision 11, with Decision 20's snapshot step)
Run by the fourth Wave 1 coordinator (board id agent-eb81, Opus 5.5 high) on 2026-12-11, 10:25 to 11:07 EST, on the tree as it stood after the last Wave 1 task was approved, with no agent working. Everything here is CLAIMED: Chromium, unit and Rust tests only. Nothing was run in the Mac app, and no app was built.

## What the gate covers
- Every Wave 1 task on the board: 128 tasks, each approved by an Opus reviewer (the 30 Early cards were already committed with Wave 0 in `96481de`). The task-by-task lists are in `COORDINATOR-LOG.md` (batch results 1 to 7). They include the follow-ups made during the wave (ED-3c, CB-5b, CB-15b, RP-17b, RP-17c, WD-8b, WD-17b, CH-6b, CH-F25, ED-16b, ED-10b).
- Batch 7 (this coordinator, 08:15 to 10:25 EST, in three parts): ED-16b T754, ED-10b T755, CB-2 T650, RP-19 T715, TY-13 T729, TY-14 T730 (after one repair), CB-5b T746 (after one repair), PV-14 T712, CB-15b T748, PV-6 T702, RP-20 T716, TY-16 T732, RP-18 T635.

## Before the checks: the Chicago snapshot (Decision 20)
- `npm test -- src/export/chicagoUnchanged.test.ts` before: 6 of 12 failed (the Word parts of fixtures a to d, documentBlocks and the PDF hash of d), as expected all wave.
- Re-recorded once: `npm test -- src/export/chicagoUnchanged.test.ts -u`: "Snapshots 6 updated", 12 passed. Then run twice without `-u`: 12 passed both times. Snapshot diff: 102 insertions, 57 deletions; new SHA-256 `9ea978828ce469c7600fd7e67e5d5976eb54f484a8ba1b3461a7338f85095110`.
- An Opus gate reviewer read the whole snapshot diff against the "Chicago output lines" of 27 notes files (AP-3, AP-5, AP-7, CH-3 to CH-14, CH-21, CH-6b, CH-F25, WD-2 to WD-10) and searched the other notes: **ACCEPT**. Word parts: WD-6 (styles), WD-7 (Bibliography and Notes headings in the contents), WD-8 (page breaks on the heading), WD-9 (contents with page numbers, `_Toc` bookmarks, cached footer number), WD-10 (endnote document keeps the old contents field). Fixture d text: CH-3 (seven authors), CH-4 ("n.d."), CH-6b (en dash), CH-7 (authorless site), CH-9 (report), CH-10 (conference), CH-14 (other). Only fixture d's PDF hash changed, and only through those CH cards; the one PDF renderer change (CB-4, tabs drawn as spaces) is not reached by any fixture. No changed line is unclaimed.
- The out-of-date comment in `src/export/chicagoUnchanged.test.ts` (report, conference and other "stay placeholders"; builders "in src/research/citations.ts") was replaced with the reviewer's wording. No test line changed.

## The checks, with their output
| Check | Command | Result |
|---|---|---|
| TSC | `npx tsc -b` | exit 0 |
| UNIT | `npm test` | exit 1: `Test Files 1 failed, 295 passed (296)`, `Tests 1 failed, 3955 passed, 3 expected fail, 1 skipped (3960)`. The one: `src/editor/languageViews.test.ts` "handles 50,000 words of mixed text in under a second" (run beside cargo and the browser suite; on the busy-Mac list). Alone: 20 of 20 passed (`rerun-unit.log`). The 3 expected fails are AP-4's `it.fails` cases (APA limits recorded for the owner). |
| BUDGET | `npm test -- src/layoutPrimitives.test.ts` | exit 0: 3 passed. `src/layoutBudget.json` against `96481de`: `src/styles.css` 90 -> 89, `src/research/pdf/pdf.css` added at 0; no number raised. |
| GUARDS | `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` | exit 0: 3 files, 33 passed |
| RATCHET | `npm test -- src/fileSize.test.ts` | exit 0: 2 passed. `src/App.tsx` 2605 lines (budget 2699), `src/Writer.tsx` 1655 (budget 1678); `src/fileSizeBudget.json` unchanged. |
| PINNED (after the re-record) | `npm test -- src/export/chicagoUnchanged.test.ts` | exit 0: 12 passed |
| CARGO | `scripts/test-slot.sh --slot1 "GATE-1 cargo" -- cargo test --locked --offline --manifest-path src-tauri/Cargo.toml --jobs 1 -- --test-threads=1` | exit 0: `test result: ok. 274 passed; 0 failed; 2 ignored` (one old dead-code warning, `health_of` in `src/health.rs`) |
| E2E, whole suite, three workers | `scripts/test-slot.sh "GATE-1 e2e" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- --trace off --output node_modules/.cache/personal-word-beta/v6/GATE-1-out'` | exit 1: 1788 tests, **1587 passed, 1 failed, 200 skipped** (31.1 min). The one: `tests/drop-target.spec.ts:123` "the Projects import control is reachable by keyboard" (90 s timeout waiting for the file chooser; on the busy-Mac list). Alone, one worker, `--repeat-each 3`: 3 of 3 passed (`rerun-e2e.log`). |
| docs | `git status --short docs/` at the start and the end of the run | the same; the only tracked file changed under `docs/` by the wave is `docs/agent-work/2026-12-09-0.6.0/notes/CB-22.md` (a task's notes). No picture, PDF or Word file under `docs/` was changed by a test. |

Logs: `node_modules/.cache/personal-word-beta/v6/GATE-1-logs/` (`tsc.log`, `unit.log`, `rerun-unit.log`, `budget.log`, `guards.log`, `ratchet.log`, `pinned.log`, `cargo.log`, `e2e.log`, `rerun-e2e.log`) and `.../gate1-logs/` (the snapshot runs and the collected Chicago output lines).

## Against Gate 0 (`notes/GATE-0.md`) and the baseline (`BASELINE.md`)
| | Gate 0 | Gate 1 | Reading |
|---|---|---|---|
| TSC | exit 0 | exit 0 | same |
| Unit | 224 files, 2954 passed, 0 failed, 1 skipped | 296 files, 3955 passed, 1 failed (load; passed alone), 3 expected fail, 1 skipped | about 1000 new tests; no real failure |
| Rust | 158 passed, 0 failed, 2 ignored | 274 passed, 0 failed, 2 ignored | 116 new tests; no failure |
| Browser | 1577 tests, 1377 passed, 0 failed, 200 skipped | 1788 tests, 1587 passed, 1 failed (load; passed 3 of 3 alone), 200 skipped | 211 new tests; the same 200 skipped by design; no real failure |
| Chicago snapshot | pinned, passes | re-recorded once, diff reviewed and accepted, passes | as Decision 20 says |

## What is not proved here
Nothing ran in the Mac app or in WebKit. Every "Mac-only check" line in the notes files waits for the real-app session (FIN-6), including the named check "Do pictures show in the built app?" (owner, Question A), RP-20's Print panel, RP-18's caret at a page split, and TY-16's export time in the built app.
