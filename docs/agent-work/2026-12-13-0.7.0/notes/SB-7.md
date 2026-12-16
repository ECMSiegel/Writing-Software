# SB-7 -- The rail on Read, Bibliography and Comments, measured in every look (w1-sonnet-e, Sonnet medium)

## What changed
Created `tests/sb-rail-destination.spec.ts` (five per-look tests plus one comparison test). No product code changed. Result: the rail is as written in all five looks.
Project: Blank (1 section) + 2 added = three sections, one source added by CSL JSON import; 1440 x 900, light. Bibliography is the Research rail's first line ("bibliography"); its page is `.bibliography-page`. The card's "title page" was not added (a Blank project has none; not needed for the rail).

## Table (look x page: each line's state / progress / background; remainder covers = the muted `::after` covers the active line)
Same in all five looks: Read (top of section 1): Manuscript lines = [active (data-progress, remainder covers, 0 %), idle, idle]. Bibliography: Research lines = [bibliography active (no data-progress, so no remainder), source idle]. Comments: all five lines (3 manuscript, 2 research) idle.
| look | active line bg | idle line bg |
|---|---|---|
| default | rgb(0,105,217) | rgb(108,108,116) |
| paper | rgb(31,92,153) | rgb(98,94,83) |
| sepia | rgb(138,74,14) | rgb(102,85,58) |
| night | rgb(31,95,192) | rgb(74,82,102) |
| high-contrast | rgb(0,64,160) | rgb(43,43,43) |
The long grey line at 0 % on Read is the active line with its muted remainder covering it (hand-test line 1). Bibliography's active line has no progress remainder, so it is drawn long in the accent. On all three pages no `.sidebar-groups .group-title` is weight 700, no group has `data-open`, no `.entry-main` is in the `--text` colour (pointer at (0,0), focus blurred).

## Fail-first
n/a (measures written behaviour). Shown to fail by asserting two active lines on Read in the registered spec (a scratch copy cannot run: Playwright only runs files under tests/); restored by hand and diffed against the good copy. Output: `Expected: 2 / Received: 1`, `5 failed, 1 passed` (log SB-7-logs/e2e-failfirst.log). Order: a first run of an earlier draft failed on a wrong Bibliography selector (my selector, fixed to `.bibliography-page`); the passing run came before the failing run.

## Checks
- TSC `npx tsc -b`: reports `src/main.tsx(13,1): error TS6133: 'installWebMenuGuard' is declared but its value is never read.` That file is held by T885 (w1-sonnet-b, MN-16), not mine; not touched. My spec: strict test-file tsc exit 0, no output.
- GUARDS: `Test Files 3 passed (3)  Tests 33 passed (33)`.
- E2E: `6 passed (29.1s)`. Executed: the rail marks the place on Read, Bibliography and Comments (default / paper / sepia / night / high-contrast) and "the five looks give the same line states on each page". Skipped none. New spec: 6 tests.

## Mac-only check
In the Mac app open Read, then Bibliography, then Comments in Paper and Night: Read and Bibliography show one lengthened accent line; Comments shows none; no row or heading text turns bold or dark.

## Document lines
On Read and Bibliography the sidebar's rail marks where you are; no row or heading text is lit.

## Card/code differences
None.

## Repair (w1-opus-repair-a, after rejection by w1-rev-b 2026-12-14T19:42; reviewer now w1-rev-c)
No product code changed.

### What changed (supersedes "Project:" above)
- `start()` now builds the card's project: **a title page and three sections** from the Chicago template (its sections are Title page, Introduction, Main text, Conclusion; the spec checks those four sidebar rows), with title-page content typed into the Title page ("Rail paper", Enter, "A. Student"), then one source by CSL JSON import as before, then the first Manuscript row (Title page) is opened. Chicago was used instead of APA so the Bibliography page and its rail line stay "Bibliography" and no section has to be deleted.
- Read: `expect(read.length).toBe(4)` (title page + three sections), and `read[0]` (the Title page's line) must be the one active line at the top. Every other step-2 assertion kept.
- "the five looks give the same line states on each page" can now fail: it first asserts that `stateSets` holds exactly the pages read, bibliography and comments, each with all five looks, then compares.

### Fail-first (log `v7/SB-7-logs/repair-fail-first.log`, one slot, one build)
Doctored copy: the Read count assertion changed to `.toBe(2)` (marked FAIL-FIRST DOCTOR), then the whole spec, then the comparison test alone:
```
  ✘  1 ... (default)   ✘  2 ... (paper)   ✘  3 ... (sepia)   ✘  4 ... (night)   ✘  5 ... (high-contrast)
    Error: Read: one active manuscript line
    Expected: 2
    Received: 1
  ✘  6 tests/sb-rail-destination.spec.ts:159:1 › the five looks give the same line states on each page
    Error: pages recorded
  6 failed
--- -g "five looks" alone:
  ✘  1 tests/sb-rail-destination.spec.ts:159:1 › the five looks give the same line states on each page (95ms)
    Error: pages recorded
  1 failed
```
This also shows the new title-page fixture reaches Read in all five looks with exactly one active line. The doctor line was then put back to `.toBe(1)` by hand (`grep -c FAIL-FIRST` -> 0).

### Table with the title page (supersedes the table above; from the green run's console lines)
Each line: state, `+p` = has `data-progress`, `cover` = the muted `::after` remainder covers it; the active line's background.
| look | Read (Manuscript: Title page, Introduction, Main text, Conclusion) | Bibliography (Research: Bibliography, source) | Comments (4 manuscript + 2 research) |
|---|---|---|---|
| default | **Title page** active +p cover rgb(0,105,217); idle; idle; idle | Bibliography active rgb(0,105,217); idle | all 6 idle |
| paper | **Title page** active +p cover rgb(31,92,153); idle x3 | Bibliography active rgb(31,92,153); idle | all 6 idle |
| sepia | **Title page** active +p cover rgb(138,74,14); idle x3 | Bibliography active rgb(138,74,14); idle | all 6 idle |
| night | **Title page** active +p cover rgb(31,95,192); idle x3 | Bibliography active rgb(31,95,192); idle | all 6 idle |
| high-contrast | **Title page** active +p cover rgb(0,64,160); idle x3 | Bibliography active rgb(0,64,160); idle | all 6 idle |
The same state set in all five looks (Default does not differ). On Read at the top, the active line is the Title page's; its muted remainder covers it at 0 %, which is the "long grey line" of ledger SB-b (hand-test line 1). Bibliography's active line has no progress remainder, so it is drawn long in the accent. No heading is bold, no group has `data-open`, no row is in the `--text` colour on any of the three pages. Result: as written; no product change; no stop-and-ask.

### Checks (after the last spec edit)
- E2E, slot 2, log `v7/SB-7-logs/repair-e2e.log` (18:24-18:30 local; the doctor was removed at about 17:44):
  `scripts/test-slot.sh "SB-7" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/sb-rail-destination.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/SB-7'`
```
  ✓  1 ... (default)  ✓  2 ... (paper)  ✓  3 ... (sepia)  ✓  4 ... (night)  ✓  5 ... (high-contrast)
  ✓  6 tests/sb-rail-destination.spec.ts:159:1 › the five looks give the same line states on each page (140ms)
  6 passed (1.2m)
```
  No skips. (An earlier copy of this run was stopped by my tool's time limit while building; log kept as `repair-e2e-killed-by-tool-limit.log`.)
- TSC `npx tsc -b`: no output, exit 0 (the main.tsx TS6133 of the first run is gone).
- GUARDS: `Test Files 3 passed (3)  Tests 33 passed (33)`.
- Strict test tsc on tests/sb-rail-destination.spec.ts: no output, exit 0.

## Progress
Done: all four rejection items. Next: `done`, msg w1-rev-c. Files: tests/sb-rail-destination.spec.ts uncommitted edits (new file); notes/SB-7.md uncommitted edits.
