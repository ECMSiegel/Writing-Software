# GATE-2 -- the Wave 2 gate (PLAN.md Decision 11; Decision 20: Chicago output CLOSED)
Run by the Wave 2 coordinator (board id agent-9227, Opus 5.5 high) on 2026-12-11, 13:55 to 14:50 EST, on the tree as it stood after the last Wave 2 task was approved, with no other agent working (the GATE-2a follow-up ran after the full suite; see below). Everything here is CLAIMED: Chromium, unit and Rust tests only. Nothing was run in the Mac app, and no app was built.

## What the gate covers
All 19 Wave 2 cards and two follow-ups, 21 board tasks, each approved by an Opus reviewer:
- Batch 1 (11:20 to 13:14 EST): AP-9 T756, AP-10 T757, AP-11 T758, AP-13 T759, AP-12 T760, AP-14 T761, AP-15 T762, AP-16 T763, AP-17 T764, AP-18 T765, AP-19 T766 (after one repair), AP-20 T767, AP-21 T768, CB-12 T769, CB-13 T770 (after one repair: screenshots), CB-23 T771, RP-21 T772.
- Batch 2 (13:25 to 13:55 EST): AP-22 T773, AP-23 T774, and the follow-up AP-13b T775 (the editor's own page numbers follow the project's layout).
- At the gate: follow-up GATE-2a T776 (the one browser failure below).

## Chicago output (Decision 20, closed in Wave 2)
PINNED: `npm test -- src/export/chicagoUnchanged.test.ts`: 12 passed, no `-u`. `git status --short src/export/__snapshots__` prints nothing; the snapshot's SHA-256 is `9ea978828ce469c7600fd7e67e5d5976eb54f484a8ba1b3461a7338f85095110`, the same as at Gate 1. The stored Word hashes (`src/export/multiparagraphNote.test.ts`, `src/export/document.test.ts`) pass unchanged. AP-22 adds a guard (`src/export/chicagoStyleSame.test.ts`, `tests/ap-chicago-lazy.spec.ts`): a Chicago project's Word parts, PDF hash and Markdown are the same with the style absent and with "chicago", and a Chicago project never loads the APA engine or worker.

## The checks, with their output
| Check | Command | Result |
|---|---|---|
| TSC | `npx tsc -b` | exit 0 |
| UNIT | `npm test` (run beside CARGO) | exit 1: `Test Files 1 failed, 306 passed (307)`, `Tests 1 failed, 4023 passed, 3 expected fail, 1 skipped (4028)`. The one: `src/research/pdf/quoteMatch.test.ts` "compares against 300 pages in a few seconds at most" (6.5 s; on the busy-Mac list). Alone: 21 of 21 passed (`rerun-unit.log`). The 3 expected fails are AP-4's `it.fails` cases, as at Gate 1. |
| BUDGET | `npm test -- src/layoutPrimitives.test.ts` | exit 0: 3 passed. `src/layoutBudget.json` unchanged since `caa3d01`. |
| GUARDS | `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` | exit 0: 3 files, 33 passed |
| RATCHET | `npm test -- src/fileSize.test.ts` | exit 0: 2 passed. `src/App.tsx` 2,612 lines (budget 2,699), `src/Writer.tsx` 1,664 (budget 1,678); `src/fileSizeBudget.json` unchanged. |
| PINNED | `npm test -- src/export/chicagoUnchanged.test.ts` | exit 0: 12 passed; snapshot unchanged (above) |
| CARGO | `scripts/test-slot.sh --slot1 "GATE-2 cargo" -- cargo test --locked --offline --manifest-path src-tauri/Cargo.toml --jobs 1 -- --test-threads=1` | exit 0: `test result: ok. 275 passed; 0 failed; 2 ignored` (the new one is AP-21's APA template test) |
| E2E, whole suite, three workers | `scripts/test-slot.sh "GATE-2 e2e" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- --trace off --output node_modules/.cache/personal-word-beta/v6/GATE-2-out'` | exit 1: 1828 tests, **1627 passed, 1 failed, 200 skipped** (30.2 min). The one: `tests/sb-motion-projects.spec.ts:125` "returning with the keyboard runs no animation". Alone, one worker, `--repeat-each 3`: failed 1 of 3 (`rerun-e2e.log`), so not a busy-Mac failure. |
| GATE-2a (T776) | follow-up, Sonnet worker, Opus reviewer | Cause shown: a test race, not a product fault. Unchanged, the test failed 7 of 10 alone; a probe in a scratch copy showed the editor sheet's entrance animation from opening the project still running (17 to 33 ms of 180) when `watch()` started, in all 10 runs. Fix: one line in `tests/sb-motion-projects.spec.ts` (wait for no running animations before `watch()`, as the pointer test does; an animation started by Enter still fails the test). The spec file `--repeat-each 10`: 60 of 60 passed; TSC and GUARDS pass. Approved. The full suite was not run again after this one test line. |
| docs | `git status --short docs/` at the start and the end | the same outside the plan folder; inside it only notes files changed. No picture, PDF or Word file under `docs/` was changed by a test. |

Logs: `node_modules/.cache/personal-word-beta/v6/GATE-2-logs/` (`tsc.log`, `unit.log`, `rerun-unit.log`, `budget.log`, `guards.log`, `ratchet.log`, `pinned.log`, `cargo.log`, `e2e.log`, `rerun-e2e.log`, `docs-start.txt`, `docs-end.txt`).

## Against Gate 1 (`notes/GATE-1.md`)
| | Gate 1 | Gate 2 | Reading |
|---|---|---|---|
| TSC | exit 0 | exit 0 | same |
| Unit | 296 files, 3955 passed, 1 failed (load), 3 expected fail, 1 skipped | 307 files, 4023 passed, 1 failed (load; passed alone), 3 expected fail, 1 skipped | 68 new tests; no real failure |
| Rust | 274 passed, 0 failed, 2 ignored | 275 passed, 0 failed, 2 ignored | 1 new test; no failure |
| Browser | 1788 tests, 1587 passed, 1 failed (load), 200 skipped | 1828 tests, 1627 passed, 1 failed (a test race, fixed by GATE-2a), 200 skipped | 40 new tests; the same 200 skipped by design |
| Chicago snapshot | re-recorded once, accepted | unchanged, passes (closed) | as Decision 20 says |
| Size | App 2,605 / Writer 1,655 | App 2,612 / Writer 1,664 | within the unchanged budgets |

## What is not proved here
Nothing ran in the Mac app or in WebKit. APA as a user sees it (the editor's in-text citations, the References page, the Word and PDF files in Word and Preview, the APA worker under the app's content security policy, typing speed with 50 citations) waits for the owner's hand check. Known APA limits and the owner's new Wave 3 card ("move citations on switch") are listed in `COORDINATOR-LOG.md`.
