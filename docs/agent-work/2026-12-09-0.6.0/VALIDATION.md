# VALIDATION -- the final gate of Writing Software 0.6.0 (FIN-5)
Run by the Wave 3 coordinator (board id agent-8f9e, Opus 5.5 high) on 2026-12-11, from 16:50 EST, on the tree as it stood after the last Wave 3 task was approved, with no other agent working. Everything here is CLAIMED: unit, Rust and Chromium tests, plus the PDF readers on this Mac. Nothing was run in the Mac app (FIN-6 is a ready-to-run sheet, `NATIVE.md`).

## What the gate covers
Wave 3: AP-24 T777 (the citation-style switch moves in-text citations before their punctuation and moves back only those; approved first review, after one hand-off), FIN-2 T778 (licence notices), FIN-1 T779 (documents; project `AGENTS.md` line 31 by the owner's button, never committed), FIN-4 T780 (`HANDTEST.md`), FIN-3 T781 (version 0.6.0, changelog) (FIN-1, FIN-3, FIN-4 each after one repair), and the gate follow-up GATE-3a T782 (below). Waves 0 to 2 are committed (`96481de`, `caa3d01`, `f272c65`).

## The Validation list (PLAN.md, "At the end (FIN-5)")
| Check | Command | Result |
|---|---|---|
| TSC | `npx tsc -b` | PASS: exit 0 |
| UNIT | `npm test` (run beside CARGO and the browser suite) | `Test Files 1 failed, 307 passed (308)`, `Tests 1 failed, 4059 passed, 3 expected fail, 1 skipped (4064)`. The one: `src/research/pdf/quoteMatch.test.ts` "compares against 300 pages in a few seconds at most" (busy-Mac list; the same one as Gate 2). Alone: 21 of 21 passed (`rerun-unit.log`). The 3 expected fails are AP-4's `it.fails` cases. PASS by the busy-Mac rule. |
| CARGO | `scripts/test-slot.sh --slot1 "GATE-3 cargo" -- cargo test --locked --offline --manifest-path src-tauri/Cargo.toml --jobs 1 -- --test-threads=1` | PASS: exit 0, `test result: ok. 276 passed; 0 failed; 2 ignored` (with the version-edited `Cargo.lock`, `--locked --offline`) |
| E2E, whole suite, three workers | `scripts/test-slot.sh "GATE-3 e2e" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- --trace off --output node_modules/.cache/personal-word-beta/v6/GATE-3-out'` | Run twice. **First run** (16:51-17:47 EST, 48 min, Mac load about 17, beside UNIT and CARGO): 1830 tests, 1618 passed, 12 failed, 200 skipped. Six were every test of `tests/my-updates.spec.ts`: the spec hard-coded version 0.5.0 and mocked a "newer" v0.6.0, broken by FIN-3's version change (Decision 7). Follow-up **GATE-3a T782** (Sonnet worker, Opus reviewer, approved 17:31 EST): the spec reads the version from `package.json` and mocks the next minor version; alone 6 passed, `--repeat-each 3` 18 passed. **Final run, on the final tree after GATE-3a** (17:50-18:35 EST, 44.5 min, `e2e-final.log`): **1830 tests, 1623 passed, 7 failed, 200 skipped** (the same 200 skipped by design). The 7, re-run alone, one worker, `--repeat-each 3` (`rerun-e2e.log`, load about 5): `tests/ch-source-form-a.spec.ts:39` 3/3, `tests/ed-open-note.spec.ts:36` 3/3, `tests/layout.spec.ts:126` 3/3, `tests/rp-footnotes.spec.ts:507` (b) 3/3, `tests/sb-page-header.spec.ts:117` 3/3, `tests/rp-tables.spec.ts:559` (i) 3/3, and the first run's `tests/fp-quiet-scroll.spec.ts:103` 3/3 passed; `tests/rp-lists.spec.ts:372` case (h) (60-page list keystroke budget, median 28.3-28.7 ms against 25) failed 3/3. It is on the busy-Mac list; to rule out a Wave 3 cause it was timed A/B on a clean copy of the Wave 2 tree (`git archive f272c65`, same slot, alternating, `ab-rp-lists.log`): final tree 4 of 6 passed, Wave 2 tree 5 of 6 passed; both trees show the same two modes (about 22 s and pass, or about 30-37 s and a median of 25.7-28.6 ms). Reading: a timing flake that the Wave 2 tree shares, not a Wave 3 regression. **Later, on a quiet Mac (18:58 EST, after the Wave 3 commit, load about 5; `GATE-3-logs/ab2/*.json`):** both trees built once, 5 alternating runs each: final tree 5 of 5 passed (start median 17.2-18.4 ms, middle 19.2-20.7), Wave 2 tree 5 of 5 passed (start 17.3-17.9, middle 19.1-20.6): the same numbers, so the "failed 3/3 alone" above was the Mac's load. PASS by the busy-Mac rule, with that case written down. |
| BUDGET | `npm test -- src/layoutPrimitives.test.ts` | PASS: 3 passed; `src/layoutBudget.json` unchanged |
| GUARDS | `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` | PASS: 3 files, 33 passed |
| RATCHET | `npm test -- src/fileSize.test.ts` | PASS: 2 passed; `src/App.tsx` 2,612 (budget 2,699), `src/Writer.tsx` 1,664 (budget 1,678) |
| PINNED (Chicago closed) | `npm test -- src/export/chicagoUnchanged.test.ts` | PASS: 12 passed, no `-u`; `git status --short src/export/__snapshots__` empty; SHA-256 `9ea978828ce469c7600fd7e67e5d5976eb54f484a8ba1b3461a7338f85095110`, the same as Gates 1 and 2 |
| Citation fixtures, both styles | `npm test -- src/research/chicago src/research/apa/fixtures.test.ts` | PASS: 18 files, 222 passed, 3 expected fail (AP-4's `it.fails`: a conference date range, "as cited in", the D6 limit) |
| Three readers on the Typst samples (Decision 16) | CARGO's `samples_are_written_for_the_readers` wrote `readers-latin.pdf`, `readers-rtl.pdf`, `readers-rtl-arial.pdf` at 16:57; TY-15's probes (poppler `pdftotext`, PDF.js 6.5.438 `getTextContent`, Apple PDFKit `findString`) run on them | Output identical, line for line, to TY-15's recorded result (`readers-out.txt`). Latin: all three readers find both probes. Greek, Cyrillic, `عليكم`, unpointed `שלום`: found by all three. `السلام` (lam-alef): PDFKit 4, poppler 0, PDF.js 0. Pointed `שָׁלוֹם`: exact 0 in all three (found loosely with points ignored). As recorded in `docs/limitations.md`; one reader failing is recorded, not hidden. |
| docs | `git status --short docs/` at the start and the end | PASS: the only differences are three new files in the plan folder written by people, not tests (`NATIVE.md`, `VALIDATION.md`, `notes/GATE-3a.md`); no picture, PDF or Word file under `docs/` was changed by a test |
| Build | `touch src-tauri/src/lib.rs` then `npm run tauri build` (slot 1) | Run AFTER the Wave 3 commit (the commit holds this file, so the build result is recorded in `COORDINATOR-LOG.md` and `NATIVE.md`, not here). Acceptance: the bundle's `Info.plist` reports 0.6.0. |

Logs: `node_modules/.cache/personal-word-beta/v6/GATE-3-logs/` (`tsc.log`, `unit.log`, `rerun-unit.log`, `budget.log`, `guards.log`, `ratchet.log`, `pinned.log`, `fixtures.log`, `cargo.log`, `e2e.log`, `readers-out.txt`, `docs-start.txt`, `docs-end.txt`, `build.log`).

## Against Gate 2 (`notes/GATE-2.md`) and the baseline
| | Gate 2 | Final gate | Reading |
|---|---|---|---|
| TSC | exit 0 | exit 0 | same |
| Unit | 307 files, 4023 passed, 1 failed (load), 3 expected fail, 1 skipped | 308 files, 4059 passed, 1 failed (load, the same test; passed alone), 3 expected fail, 1 skipped | 36 new tests (AP-24's move rule, setting and field tests); no real failure |
| Rust | 275 passed, 0 failed, 2 ignored | 276 passed, 0 failed, 2 ignored | AP-24's `store.rs` test; no failure |
| Browser | 1828 tests, 1627 passed, 1 failed (a test race, fixed by GATE-2a), 200 skipped | 1830 tests, 1623 passed, 7 failed (6 passed alone 3/3; `rp-lists` (h) is a timing flake shared with the Wave 2 tree), 200 skipped | 2 new tests (AP-24's spec); the same 200 skipped; no Wave 3 regression found |
| Chicago snapshot | unchanged | unchanged | closed |
| Size | App 2,612 / Writer 1,664 | App 2,612 / Writer 1,664 | AP-24 added 0 lines to App |
Baseline (`BASELINE.md`, `notes/GATE-0.md`): unit 2954 passed, Rust 158, browser 1577 tests with 0 failed and 200 skipped by design.

## What is not proved here
Nothing ran in the Mac app or in WebKit. The PDF viewer in the app's web view, pictures under the content security policy, the Print panel (and the macOS 26 risk), the APA worker in the packaged app, typing speed with 50 APA citations, RP-18's caret, Word files in Microsoft Word and the switch move as a writer sees it wait for the owner's hand check (`NATIVE.md`, `HANDTEST.md`). The Apple silicon build is made by GitHub after the push (`ci.yml`, `release.yml`); it has never been compiled or tested on Apple silicon.

## Follow-up gate (2026-12-11 evening, after `adef424`)
Run by the follow-up coordinator (board id agent-fd30, Opus 5.5 high) from 19:45 EST on the tree after CI-1 T783 and AP-24b T784 were approved (both on the first review, Opus reviewer), with no agent working. CLAIMED, as above. Nothing ran on GitHub (nobody here can run its runners); nothing ran in the Mac app.
- **What changed:** CI-1: `.github/workflows/ci.yml` (a `unit` job; the browser suite as a matrix of five shards, one worker each, `fail-fast: false`, 50 min each, one failure artifact per shard; the Rust job installs poppler and runs one test at a time, 45 min), `playwright.config.ts` (`retries: 2` only when `CI` is set; 0 here), `.github/workflows/release.yml` (both inline path checks match credential/secret/token as whole words, as `scripts/verify-release.py` already did; before, they refused `src/designTokens.test.ts`). AP-24b: a notice "Could not save a snapshot -- the citation style was not changed." when the snapshot before a citation-style switch fails; `docs/limitations.md` says so and lists the loose comment. Details: `notes/CI-1.md`, `notes/AP-24b.md`.

| Check | Result |
|---|---|
| TSC | PASS: exit 0 |
| BUDGET, GUARDS, RATCHET, PINNED | PASS: 6 files, 50 passed; snapshot SHA-256 `9ea97882...5095110` unchanged; `src/App.tsx` 2,612 |
| UNIT (`npm test`, beside CARGO and the browser suite, load 23-29) | `Test Files 2 failed, 306 passed (308)`, `Tests 2 failed, 4060 passed, 3 expected fail, 1 skipped (4066)`. The two: `quoteMatch.test.ts` "300 pages" (busy-Mac list) and `apa/fixtures.test.ts` fixture 44 ("Test timed out in 5000ms", the file's first case; new to the busy-Mac list). Both files alone, three times: 73 passed, 3 expected fail, each time (`rerun-unit.log`). PASS by the busy-Mac rule. |
| CARGO (slot 1, cold from an empty debug cache at 19:05: `Finished` in 15m 26s, ELAPSED 1056 s; then the gate run on the final tree) | PASS: exit 0, `276 passed; 0 failed; 2 ignored` both times |
| E2E, whole suite, three workers (slot 2, 19:45-20:18 EST, 33.4 min) | 1831 tests, **1630 passed, 1 failed, 200 skipped** (the same 200 by design). The one: `tests/my-toolbar.spec.ts:8` (also on CI-1's list of tests that failed now and then on GitHub). Alone, `--repeat-each 3`: 3 passed (`rerun-e2e.log`). PASS by the busy-Mac rule. One test more than the final gate: AP-24b's. |
| docs | PASS: only hand-written changes (`docs/limitations.md`, `docs/validation.md`, this file); no test wrote under `docs/` |
| `scripts/verify-release.py` manifest | In a scratch clone of HEAD, a manifest made the way `release.yml` makes it passes `source_evidence(...)`; the "do not exactly match" failure in HANDOFF came from `scripts/package-source.py`'s manifest, whose own path check drops `src/designTokens.test.ts` (substring "token"; not fixed here). |

Logs: `node_modules/.cache/personal-word-beta/v6/FU-logs/` (`tsc.log`, `quick.log`, `unit.log`, `rerun-unit.log`, `cargo-cold.log`, `cargo.log`, `e2e.log`, `rerun-e2e.log`). Against the final gate above: the same checks, +2 unit tests and +1 browser test (AP-24b), no new real failure.

## Follow-up 2 (2026-12-11 late evening, after the first GitHub run on `570c181`)

GitHub run 48915936716 (macos-15, Apple silicon): Rust 276 passed; browser parts 2-5 passed (4 tests only on a retry); two failures, both fixed in tests only (no product code changed; cards CI-2a, CI-2b in `PLAN-FU-follow-up.md`, notes `notes/CI-2a.md`, `notes/CI-2b.md`, both approved by an Opus reviewer).
- `tests/ap-switch.spec.ts:199` (both styles): Backspace was pressed before the editor had read the click's caret (and Playwright's `End` on a Mac scrolls, it does not move the caret), so it acted on the old caret and removed nothing. The test now focuses the editor, clicks the line's end and waits until the editor's own caret is there before Backspace. Fail-first with the caret update held back 400 ms: old test 4/4 failed with the runner's message, new test 6/6 passed.
- `src/research/pdfDetails.test.ts` scaling (9.0x vs limit 8x): the code is linear; process CPU time also counts garbage-collector and compiler threads. `src/test/expectLinear.ts` now times each run as the smaller of CPU and wall time and accepts a wider span; the two pdfDetails scaling tests run 120 KB to 1,920 KB (limit 64x, linear about 16x) and check the packet was read. Fail-first: a quadratic XMP scan fails at 109.7x (reviewer's own check: 192.8x).

| Check (final tree, coordinator) | Result |
|---|---|
| TSC | PASS: exit 0 |
| BUDGET, GUARDS, RATCHET, PINNED | PASS: 6 files, 50 passed; `git status --short src/export/__snapshots__` empty (snapshot unchanged) |
| The five users of `expectLinear` (`expectLinear`, `pdfDetails`, `xmlScan`, `endnoteImport`, `pageCopy`), `CI=1`, five times | PASS: 55 passed each time (5/5) |
| `tests/ap-switch.spec.ts`, whole file, `CI=1`, 1 worker, no retries, `--repeat-each 10` (slot 2) | PASS: 60 passed (6.6 min) |

Only tests changed, so the full unit and browser suites were not re-run. Logs: `node_modules/.cache/personal-word-beta/v6/CI2-logs/` (`tsc.log`, `unit-final.log`, `e2e-final.log`, the run's logs). CLAIMED until the next GitHub run.
