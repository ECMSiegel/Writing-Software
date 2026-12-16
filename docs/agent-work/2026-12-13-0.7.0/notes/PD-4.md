# PD-4 -- The page box names the page in view (T891)

Status: CLAIMED (Chromium only; never verified in the built Mac app).

## What changed
- `src/research/pdf/PdfViewer.tsx`: in `measure()`, factored the binary search into a local helper `pageAt(y)` and used it twice: `const low = pageAt(top)` keeps `nearest.current` and `anchor.current` on the first page whose bottom edge is below the top of the scroll area (so rendering and zoom anchoring are unchanged), while `setNearestPage(pageAt(top + region.clientHeight / 3))` sets the toolbar's page box to the page under the top third of the view (default PD-D4).
- `tests/pd-page-box.spec.ts` (created): verifies that on a 12-page PDF with hits on pages 2, 5, and 9, opening reads "1", finding the phrase jumps and reads "2", Next reads "5", Next reads "9", and typing "7" + Enter still lands on page 7.

## Fail-first output
Before editing `src/research/pdf/PdfViewer.tsx`:
Command: `scripts/test-slot.sh "PD-4-fail-first" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/pd-page-box.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/PD-4-ff'`

```text
  1) tests/pd-page-box.spec.ts:48:1 › page box reads 1 on open, follows find jumps to pages 2, 5, and 9, and still jumps when typed 

    Error: expect(locator).toHaveValue(expected) failed

    Locator:  getByRole('navigation', { name: 'PDF controls' }).getByRole('textbox', { name: 'Page', exact: true })
    Expected: "2"
    Received: "1"

  1 failed
test-slot: 01:58:43 slot 2 released (PD-4-fail-first) status=1
```

## Check output

### 1. TSC
Command: `npx tsc -b`
Reported 0 errors in PD-4 files (`src/research/pdf/PdfViewer.tsx`); 1 error in an unrelated file owned by another task (`src/export/typst/data.ts:154:7`, owned by `agent-af27` via `T824` FX-3, checked with `python3 team/team.py owner "src/export/typst/data.ts"`).
```text
src/export/typst/data.ts:154:7 - error TS2322: Type '"png" | "jpg"' is not assignable to type '"png" | "jpeg"'.
Found 1 error.
```

### 2. Test-file TSC (WORKER-BRIEF.md)
Command: `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/pd-page-box.spec.ts`
```text
Command exited with code 0.
No output from the command.
```

### 3. UNIT, GUARDS, RATCHET
Command: `npm test -- src/research/pdf/viewerMath.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/fileSize.test.ts`
```text
 ✓ src/fileSize.test.ts (2 tests) 10ms
 ✓ src/research/pdf/viewerMath.test.ts (7 tests) 13ms
 ✓ src/testEvidence.test.ts (1 test) 739ms
 ✓ src/nativeControls.test.ts (1 test) 665ms
 ✓ src/productName.test.ts (31 tests) 911ms

 Test Files  5 passed (5)
      Tests  42 passed (42)
```

### 4. E2E
Command: `scripts/test-slot.sh "PD-4" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/pd-page-box.spec.ts tests/pv-viewer.spec.ts tests/pv-find.spec.ts tests/pv-project-search.spec.ts tests/pv-quote-check.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/PD-4'`
```text
  41 passed (1.6m)
test-slot: 02:36:44 slot 2 released (PD-4) status=0
```

#### Executed and skipped breakdown by file (matches BASELINE.md)
- `tests/pd-page-box.spec.ts` (new, 1 passed, 0 skipped):
  - `page box reads 1 on open, follows find jumps to pages 2, 5, and 9, and still jumps when typed`
- `tests/pv-viewer.spec.ts` (BASELINE: 10 passed, 0 skipped -> 10 passed, 0 skipped).
- `tests/pv-find.spec.ts` (BASELINE: 11 passed, 0 skipped -> 11 passed, 0 skipped).
- `tests/pv-project-search.spec.ts` (BASELINE: 9 passed, 0 skipped -> 9 passed, 0 skipped).
- `tests/pv-quote-check.spec.ts` (BASELINE: 10 passed, 0 skipped -> 10 passed, 0 skipped).

## Mac-only check
- Hand-test line 4: find a word on page 3 in a PDF in the built Mac app (via the find field and via "Page 3" in Search all PDFs) and confirm the page box reads 3 while page 3 fills the view, not 2.

## Document lines
None.

## Progress (w1d-sonnet-b, take-over)
Checked the registered files against the notes: `measure()` in `PdfViewer.tsx` has the local `pageAt(y)` used twice, `nearest.current` stays on the first visible page, and `tests/pd-page-box.spec.ts` exists. The earlier agent's fail-first, E2E (41 passed, 0 skipped, slot released status=0), UNIT, GUARDS and RATCHET output above is complete, so nothing was redone. Handed to review as it stands.

## Progress (w1d-opus-c, repair of the rejection by w1d-rev-a)
- Added the case "Page Down moves the page box at most one page per press, ends at 12, and Home reads 1" to `tests/pd-page-box.spec.ts` (12-page PDF, the zoom it opens with, scroll area focused, Page Down until scrolling stops, page box read after scrollTop settles each time; Home reads 1). Spec tsc exit 0. Product code untouched. Waiting for a test slot.
- No fail-first for the new case: it answers the card's stop-and-ask ("scrolling by Page Down makes the box skip a page") about the code as it stands, and no product change goes with it. The card's own fail-first (Expected "2", Received "1") is above.

## Repair (w1d-opus-c) -- w1d-rev-a's one item: the Page Down stop-and-ask
CLAIMED, Chromium only. `src/research/pdf/PdfViewer.tsx` unchanged (the code was ruled right).

New case in `tests/pd-page-box.spec.ts`: "Page Down moves the page box at most one page per press, ends at 12, and Home reads 1". The 12-page PDF at 1280 x 800, at the zoom it opens with; the scroll area focused; Page Down pressed until scrollTop stops changing; after each press it waits until scrollTop reads the same twice 100 ms apart, then reads the page box; asserts no step above 1, last value 12; then Home and the box reads 1.

Answer to the stop-and-ask: **the box does not skip a page.** Page Down moves 555 px, less than a page (792 px), so the box moves 0 or 1 per press. The printed sequence (view height 595 px):
```
PD-4 page-down view=595 pageHeights=792,792,792 scrollTops=0,555,1110,1665,2220,2775,3330,3885,4440,4995,5550,6105,6660,7215,7770,8325,8880,9109 box=1,1,2,3,3,4,5,6,6,7,8,8,9,10,10,11,12,12
```
Not tested: a zoom at which a page is shorter than one Page Down step (there the box would move two pages for one press because the view moves past a whole page; that is the scroll, not the box).

E2E(tests/pd-page-box.spec.ts tests/pv-viewer.spec.ts), one slot run (log `node_modules/.cache/personal-word-beta/v7/PD-4-logs/e2e-r2.log`, run in the same slot hold as PD-5's after-build, output `v7/PD-4`):
```
  ✓   1 tests/pd-page-box.spec.ts:48:1 › page box reads 1 on open, follows find jumps to pages 2, 5, and 9, and still jumps when typed (4.4s)
  ✓   4 tests/pd-page-box.spec.ts:78:1 › Page Down moves the page box at most one page per press, ends at 12, and Home reads 1 (10.4s)
  (pv-viewer (a) to (f) and its 4 SHOTS: 10 passed)
  12 passed (53.3s)
PD4-E2E-EXIT=0
test-slot: 05:19:42 slot 1 released (PD-5+PD-4) status=0
```
Executed and skipped by file: `tests/pd-page-box.spec.ts` 2 passed, 0 skipped (1 before plus the new case); `tests/pv-viewer.spec.ts` 10 passed, 0 skipped (BASELINE 10). Spec tsc (the brief's full command) on `tests/pd-page-box.spec.ts`: exit 0, no output. TSC `npx tsc -b`: exit 0 (05:20, `v7/PD-5-logs/checks-r3.log`).
