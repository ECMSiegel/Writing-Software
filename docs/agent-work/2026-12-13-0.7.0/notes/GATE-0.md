# Wave 0 gate -- Writing Software 0.7.0 (Decision 11)
Run by the Wave 0 coordinator (`agent-2dc2`, Opus 5.5 High), 2026-12-14 from about 16:40 UTC. Status words: CLAIMED (browser tests in Chromium; nothing here is the built Mac app).

## The tree the gate ran on
- `git rev-parse HEAD`: `a89e9f3ae44ff7145c8a15213a12f6181a7e9f8d` (= origin/main; nothing committed during the wave).
- All 24 Wave 0 cards approved (T798 to T821); no task claimed or in progress; no agent running.
- `git status --short src tests src-tauri scripts playwright.config.ts package.json package-lock.json vitest.config.ts`: modified `playwright.config.ts`, `src/App.tsx`, `src/Writer.tsx`; new `src/app/` CitationCardFloat.tsx, ErrorBanner.tsx, ImportDialogs.tsx, LibraryHome.tsx, MainPane.tsx, historyProps.ts, pdfUploads.ts, sidebarHandlers.ts, useFloatLayout.ts, usePointerInput.ts, useSidebarSpy.ts, useTabSync.ts; new `src/editor/` FormatBar.tsx, RulerStrip.tsx, SectionBody.tsx, SectionNotes.tsx, WriterShell.tsx, rulerDrag.ts, useFocusBarReveal.ts, usePaneScale.ts, useRulerPrefs.ts, useSectionEditor.ts, useSectionNotes.ts; new tests `tests/browser-identity.spec.ts`, `tests/helpers/baselineMeasures.ts`, `tests/w0-writer-shape.spec.ts`, `tests/w07-baseline.spec.ts`, `tests/w07-scenes.spec.ts`; `scripts/__pycache__/` (known, never committed). Nothing under `src-tauri/`, no package file.
- Logs: `node_modules/.cache/personal-word-beta/v7/GATE-0-logs/`.

## Results
| Check | Result | Baseline (BASELINE.md) |
|---|---|---|
| TSC `npx tsc -b` | exit 0, no errors | exit 0 |
| UNIT `npm test` | 308 files; 4063 passed, 3 expected fail, 1 skipped (4067); exit 0 | 4063 / 3 / 1 |
| BUDGET `npm test -- src/layoutPrimitives.test.ts` | 3 passed; no number raised (`src/layoutBudget.json` untouched) | 3 passed |
| GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` | 33 passed | 33 passed |
| RATCHET `npm test -- src/fileSize.test.ts` (before the budget update) | 2 passed | 2 passed |
| PINNED `npm test -- src/export/chicagoUnchanged.test.ts` | 12 passed; `git status --short src/export/__snapshots__` prints nothing | 12 passed, clean |
| CARGO | not run: no Rust file and no saved-data path changed in Wave 0 (`git status --short src-tauri` prints nothing; every card is a pure move or a test) | 276 passed |
| E2E full suite (3 workers): `scripts/test-slot.sh "GATE-0" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- --trace off --output node_modules/.cache/personal-word-beta/v7/GATE-0-full'` | 1841 tests, 232 spec files: 1638 passed, 1 failed, 202 skipped; 26.8 min (16:39 to 17:06 UTC). `git status --short docs/` identical before and after (416 lines): no test wrote under `docs/` | 1832 tests, 229 (+1 W0-W) files: 1627 passed, 4 failed (all pass alone), 201 skipped |
| E2E{W07_BASELINE=1}(`tests/w07-baseline.spec.ts tests/w07-scenes.spec.ts`), output `v7/GATE-0-w07` | 2 passed (3.4 min); 122 pictures to the run's output folder; the control folders `baseline/shots/` and `baseline/scenes/` untouched (no file newer than the gate's start) | 1 + 1 passed |

## The full suite compared with BASELINE.md, file by file (script over `full.log` and BASELINE's per-file table)
Every spec file has the same number of tests and the same skips as BASELINE.md, except:
- `tests/w0-writer-shape.spec.ts` (new, W0-1): 7 passed.
- `tests/w07-scenes.spec.ts` (new, W0-C): 1 skipped (switched off without `W07_BASELINE=1`, as its card says).
- `tests/ed-read-peek.spec.ts`: 2 passed, 1 failed (BASELINE: 3 passed). See below.
BASELINE's four known flakes (drop-target:123, markdown-roundtrip:196, performance:109, rp-tables:559) all passed in this run.

## The one failure: `tests/ed-read-peek.spec.ts` -- a flake older than Wave 0 (measured)
- In the full run: `:46` "Tab on past the number hides the note": `expect(locator('.note-peek')).toBeVisible()` failed, element not found (log `full.log`; context `v7/GATE-0-full/ed-read-peek-Tab-on-past-the-number-hides-the-note/`).
- Alone (`--workers=1 --repeat-each=3`, `alone1.log`): `:34` failed 2 of 3 ("Read peek words" peek not found), `:46` and `:54` passed. So it does not "pass alone": it is intermittent.
- Rate, alone, `--workers=1 --repeat-each=10` (30 runs each; cases :34 and :46 fail, :54 never):
  | Tree | Failures / 30 | Log |
  |---|---|---|
  | final (W0-20, W0-S) | 6 | `rate-W0-20.log` |
  | `src/App.tsx` = approved W0-19 copy (W0-20 taken out) | 4 | `rate-W0-19.log` |
  | `src/App.tsx` AND `src/Writer.tsx` = base `a89e9f3` (read with `git show`, copied in) | 4 | `rate-base.log` |
  The base files fail at the same rate, so Wave 0 did not cause it; W0-B's baseline run passed it 3/3 by chance, and so did the two W0-S full runs. The swaps were a coordinator's temporary fault with no agent running, ended 17:18 UTC with both files restored and proven by `cmp` against the approved W0-20 / W0-S copies and the saved finals (TSC 0).
- Likely the same symptom as Wave 1's FX-12 "Peek at note never does nothing" (inferred, not checked).
- Ruling: board question Q055, resolved 17:22 UTC by the main session (the owner away; a test-evidence point): A -- a flake older than Wave 0, recorded here with the three measured rates; the gate passes and the Wave 0 commit is made.
- For Wave 1 (main session): FX-12 must check whether `ed-read-peek` shares its cause. Until then a failure of `tests/ed-read-peek.spec.ts` is re-run alone ten times (`--workers=1 --repeat-each=10`) and compared with these rates before anyone calls it a regression.

## The budget update (owner decision 29; the one change to `src/fileSizeBudget.json`)
Measured on the final tree (`wc -l`): `src/App.tsx` 2294, `src/Writer.tsx` 1, `src/editor/WriterShell.tsx` 533, `src/editor/SectionBody.tsx` 363. Each number = count + 100, never above 2,699 / 1,678:
```
{ "src/App.tsx": 2394, "src/Writer.tsx": 101, "src/editor/WriterShell.tsx": 633, "src/editor/SectionBody.tsx": 463 }
```
RATCHET again after the update: 2 passed, exit 0 (`ratchet-after.log`).

## The scenes after Wave 0, against the before-pictures (same day, 2026-12-14)
Script over the two manifests and the PNG bytes of `v7/GATE-0-w07` against `baseline/shots/` and `baseline/scenes/`:
- W0-B baseline: 72 records, setup differs in 0, observations differ in 0; 72 of 72 PNGs byte-identical to the control.
- W0-C scenes: 50 records, setup differs in 0, observations differ in 0; 50 of 50 PNGs byte-identical to the control.
So after all 24 cards the surfaces and combined scenes draw exactly as before (Chromium; same day, so the dated Projects pictures match too). CLAIMED: the built Mac app was not run.

## Verdict
The Wave 0 gate PASSES (CLAIMED; Chromium and headless WebKit only, never the built Mac app): every check passes; the one failure is the measured pre-existing `ed-read-peek` flake accepted by Q055; the budget update is made and RATCHET passes against it. One local commit follows (named paths only; no credit line; not pushed).
