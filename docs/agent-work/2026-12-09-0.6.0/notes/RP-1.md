# RP-1 notes (T620, wk-RP-1)
CLAIMED, not VERIFIED. Chromium only; not seen in the Mac app's WebKit.

## What changed
- `src/editor/pageMeasure.ts` (new): `offsetWithin`, `glyphLines`, `firstCharBelow` moved verbatim; the margin cache is now `getMargins(dom)` + `resetMarginCache()`. Imports nothing from `pagination.ts`.
- `src/editor/pagePlanner.ts` (new): `BlockBox`, `PageGeometry`, `PlannedBoundary`, `planPages` moved verbatim, plus the optional fields of "Provides" (`BlockBox`: `depth, notes, repeat, row, bar`; `PageGeometry`: `notePadding, noteCap`; `NoteRef`; return type: `reserves?, pageNotes?, overlong?`). All unused. `planPages` copies a unit's `row`/`repeat`/`bar` onto its boundary only when set (so existing boundaries keep their exact keys). Imports only the type `Boundary` from `pagination.ts` (erased at build).
- `src/editor/pageSpacers.ts` (new): `build` moved as `buildSpacers`; adds, unused, the three element shapes (`div`, `span[data-inline]`, `tr > td[colspan]` when `boundary.row`) and `data-nested` / `data-measure-hide` on nested spacers; key gains `-n` / `-r` suffixes only for those.
- `src/editor/pagination.ts` (540 lines, was 805): imports the three files and re-exports `planPages, BlockBox, PageGeometry, PlannedBoundary, glyphLines, offsetWithin`; `Boundary` gains optional `nested, row, repeat, bar`; `sameBoundaries` also compares `row` presence and `repeat.pos`; `paginate` calls `resetMarginCache()`. `staticPagination.ts`, `PagedSheet.tsx`, `Writer.tsx` untouched (`git diff --stat` empty). No existing test edited.
- Tests: `src/editor/pageSpacers.test.ts` (5), `tests/rp-helpers.ts`, `tests/rp-units.spec.ts` (2 tests) + snapshot `tests/rp-units.spec.ts-snapshots/rp-units-boundaries-darwin.json` (created on the UNTOUCHED tree; 13 spacers = 14 pages, the card said "12-page": 110 dense paragraphs give 14).

## Fail-first
- `pageSpacers.test.ts`: written after the file, so shown by doctoring: `b.row ? "tr"` -> `"div"` gave `AssertionError: expected 'DIV' to be 'TR'`, 1 failed | 4 passed; restored, 5 passed.
- `rp-units.spec.ts`: scratch copy of `planPages` with +1 px on every boundary `height` (restored right after the build, `diff` against the good copy empty): `Error: expect(string).toMatchSnapshot(expected) failed` ... `1 failed`, with the SAME-DOC test passing (log `v6/RP-1-logs/doctored2.log`). The first doctored run also failed on `pageStartsOk` (the order was changed so the snapshot assertion comes first).
- SAME-DOC (b) was flaky in two earlier forms (first save normalizes null attributes; keyboard sent before focus). Fixed: helper `savedEntry` drops null attributes and empty `attrs`; the script keeps "x" in the text while the entry is read, then Backspace; `selectRange` waits for focus. Final: `--repeat-each=6` = 12 passed.

## Checks (all run on the tree as it stood 2026-12-10, other agents' edits included)
- TSC: `npx tsc -b` no output (one early error in `src/App.tsx(119)` belonged to another task and went away).
- PAGEUNIT baseline (untouched tree): 5 files, 48 tests. After: same 5 files 48 tests + `pageSpacers.test.ts` 5 = 53 passed. BUDGET + GUARDS (layoutPrimitives, nativeControls, testEvidence, productName) pass (36).
- PAGESPEC baseline (untouched): fb-paged-read 2, hs8 1, pages-gap 10, pages-zoom 1, pages 6 = 20 passed. After: the same 20 passed (`v6/RP-1-logs/base.log`, `after.log`).
- `tests/rp-units.spec.ts`: 2 passed on the untouched tree and 2 passed after (and 12/12 repeated).
- `tests/performance.spec.ts` (workers=1): untouched tree 4 passed, 2 FAILED: 100k-words ordinary sections p95 80.9 ms (> 50) and page view 90-page p95 78.1 ms (> 50). After the change: 3 failed: ordinary sections p95 85.5, repeated-word p95 66.6, page-view median 42.7 (> 25). Load average was 77 to 92 (about ten agents plus a cargo build). The two 100k-word tests never use page view and fail the same way, so I read it as machine load, not RP-1. Not a measured pass: **a rerun of `tests/performance.spec.ts` on a quiet machine is still needed** (coordinator told by message). The card's "stop and ask" line on this is met on paper; the untouched tree already broke it.

## Mac-only check
Hand-test lines of the RP part: a long document in page view looks the same as before (page counts and where pages end), typing and arrow keys across a page break feel the same. CLAIMED in Chromium only; not seen in the Mac app's WebKit.

## Document lines
None for `docs/limitations.md` or `docs/user-guide.md`. For `docs/architecture.md` (FIN): "Page view: `pagePlanner.ts` (pure planner), `pageMeasure.ts` (measuring helpers), `pageSpacers.ts` (spacer drawing), `pagination.ts` (the plugin)."

## Card vs code
No difference found. (Line numbers in the card had moved; code found by name.)
