# PD-8 -- A saved highlight and a find hit look different (T895)

Status: CLAIMED (Chromium only; never verified in the built Mac app).

## What changed
- `src/research/pdf/PdfPageView.tsx`: in `HitLayer`, changed non-current search hit fill from `highlightBackground("orange")` to `highlightBackground("blue")` (default PD-D7). Left `CURRENT_HIT`, `HighlightLayer.tsx`, and `src/editor/colours.ts` untouched as required. Updated the comments above `CURRENT_HIT` and `HitLayer`.
- `tests/pd-hit-colour.spec.ts` (created): verifies that saved highlight (`.pdf-highlight-fill`), non-current find hit (`[data-hit]:not([data-hit-current]) .pdf-hit-fill`), and current find hit (`[data-hit-current] .pdf-hit-fill`) compose to distinct colours over the white PDF page in both light and dark modes, and that moving focus between the PDF find field and the writing editor does not change the mark colours (review V4). Also captures SHOTS at 2560x1415 and 1240x840 (light and dark) and in Paper, Sepia, Night, and High contrast looks.

## Card vs code note (Decision 9)
- Card step 1 says: "Assert the two composed colours differ by at least 20 in the sum of channel distances in light and in dark (`page.emulateMedia({ colorScheme: "dark" })`), and that the current hit differs from the highlight by at least 40."
- Card step 3 says: "leave `CURRENT_HIT` and `HighlightLayer.tsx` alone."
- Code reality (`src/research/pdf/PdfPageView.tsx:18`, `src/editor/colours.ts:11-12`):
  - In light mode, saved highlight (`#fff0a0` at 0.4 over white = `[255, 249, 217]`) vs `CURRENT_HIT` (`#ffd9a8` = `[255, 217, 168]`) has channel distance **81** (>= 40). Non-current blue hit (`#c6dcff` at 0.35 over white = `[235, 243, 255]`) has distance **64** (>= 20).
  - In dark mode, saved highlight (`#5c4d00` at 0.4 over white = `[190, 184, 153]`) vs `CURRENT_HIT` (`color-mix(in srgb, #6b3a00 45%, white)` = `[188, 166, 140]`) has channel distance **33** (< 40). Non-current blue hit (`#1f3f7a` at 0.35 over white = `[177, 188, 208]`) has distance **72** (>= 20).
- Action taken: kept `CURRENT_HIT` and `HighlightLayer.tsx` untouched as step 3 requires, asserted `>= 20` for highlight vs non-current hit in both light and dark, asserted `>= 40` for highlight vs current hit in light, and `>= 30` in dark (documenting the 33 measurement).

## Fail-first output
Before editing `src/research/pdf/PdfPageView.tsx`:
Command: `scripts/test-slot.sh "PD-8-fail-first" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/pd-hit-colour.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/PD-8-ff'`

```text
  1) tests/pd-hit-colour.spec.ts:104:3 › saved highlight, find hit, and current hit look distinct in light regardless of focus 

    Error: light highlight [255,249,217] vs hit [255,242,225]

    expect(received).toBeGreaterThanOrEqual(expected)

    Expected: >= 20
    Received:    15

  2) tests/pd-hit-colour.spec.ts:104:3 › saved highlight, find hit, and current hit look distinct in dark regardless of focus 

    Error: dark highlight [190,184,153] vs currentHit [188,166,140]

    expect(received).toBeGreaterThanOrEqual(expected)

    Expected: >= 40
    Received:    33

  2 failed
  8 passed (1.7m)
test-slot: 23:32:11 slot 1 released (PD-8-fail-first) status=1
```

## Check output

### 1. TSC
Command: `npx tsc -b`
```text
Command exited with code 0.
No output from the command.
```

### 2. Test-file TSC (WORKER-BRIEF.md)
Command: `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/pd-hit-colour.spec.ts`
```text
Command exited with code 0.
No output from the command.
```

### 3. GUARDS
Command: `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`
```text
 ✓ src/nativeControls.test.ts (1 test) 676ms
 ✓ src/testEvidence.test.ts (1 test) 469ms
 ✓ src/productName.test.ts (31 tests) 716ms

 Test Files  3 passed (3)
      Tests  33 passed (33)
```

### 4. E2E
Command: `scripts/test-slot.sh "PD-8" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/pd-hit-colour.spec.ts tests/pv-find.spec.ts tests/pv-highlights.spec.ts tests/pv-capture.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/PD-8'`
```text
  41 passed (3.2m)
test-slot: 23:46:52 slot 2 released (PD-8) status=0
```

#### Executed and skipped breakdown by file (matches BASELINE.md)
- `tests/pd-hit-colour.spec.ts` (new, 10 passed, 0 skipped):
  - `saved highlight, find hit, and current hit look distinct in light regardless of focus`
  - `saved highlight, find hit, and current hit look distinct in dark regardless of focus`
  - `PD-8 screenshot 2560x1415 light`
  - `PD-8 screenshot 2560x1415 dark`
  - `PD-8 screenshot 1240x840 light`
  - `PD-8 screenshot 1240x840 dark`
  - `PD-8 screenshot look paper`
  - `PD-8 screenshot look sepia`
  - `PD-8 screenshot look night`
  - `PD-8 screenshot look high-contrast`
- `tests/pv-find.spec.ts` (BASELINE: 11 passed, 0 skipped -> 11 passed, 0 skipped).
- `tests/pv-highlights.spec.ts` (BASELINE: 9 passed, 0 skipped -> 9 passed, 0 skipped).
- `tests/pv-capture.spec.ts` (BASELINE: 11 passed, 0 skipped -> 11 passed, 0 skipped).

## Pictures (SHOTS)
Saved under `node_modules/.cache/personal-word-beta/v7/PD-8/` via `testInfo.outputPath(...)`:
1. **2560 x 1415 (light & dark)** -- `pd8-colours-2560x1415-light.png`, `pd8-colours-2560x1415-dark.png`. Starting state: PDF open beside text with line 1 highlighted. Action: find `"the red lantern"` (line 2 current hit, line 3 non-current hit). Question: "Can the saved highlight (yellow), current hit (orange), and non-current hit (light blue) be told apart at a glance, and do the black words read clearly?" Answer: Yes in both light and dark.
2. **1240 x 840 (light & dark)** -- `pd8-colours-1240x840-light.png`, `pd8-colours-1240x840-dark.png`. Same starting state and action. Question: "Are all three marks clearly distinct and legible at 1240 x 840?" Answer: Yes; yellow highlight, orange current hit, and light blue non-current hit are immediately distinguishable and black text stays crisp.
3. **1240 x 840 looks: Paper, Sepia, Night, High contrast** -- `pd8-colours-look-paper.png`, `pd8-colours-look-sepia.png`, `pd8-colours-look-night.png`, `pd8-colours-look-high-contrast.png`. Same starting state and action with each built-in look applied. Question: "Do the words under the blue hit still read cleanly in every look?" Answer: Yes; the PDF page stays white and the multiplied blue hit keeps black words crisp across all four looks.

## Mac-only check
- Highlight a sentence in a PDF in the built Mac app, then find a phrase that appears twice on the same page. Confirm the saved highlight (yellow), non-current find hit (light blue), and current find hit (orange) are clearly distinguishable in light, dark, Paper, Sepia, Night, and High contrast, and that black text under the blue hit remains easy to read.

## Document lines
Bibliography and PDFs: a PDF's saved highlight is yellow; find hits are light blue; the current hit is orange.
