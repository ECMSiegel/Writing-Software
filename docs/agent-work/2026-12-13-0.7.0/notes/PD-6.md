# PD-6 -- Escape in the find box: where focus goes (reproduce only)

## What changed
- Created `tests/pd-find-escape.spec.ts` as a guard of the current Escape focus behaviour.
- No product file changed: **not reproduced in Chromium** (all assertions passed on the untouched tree; `clearFind` in `src/research/pdf/PdfViewer.tsx` already calls `regionRef.current?.focus()` and `tests/pv-find.spec.ts` "(b) Escape clears the marks and returns focus to the scroll region" already expects it).

## Fail-first
- n/a: reproduce-only; never shown failing in Chromium.

## New test cases (`tests/pd-find-escape.spec.ts`, 2 cases)
1. `Escape in find box with a match clears marks and returns focus to scroll region`
2. `Escape in empty find box moves focus to scroll region`

## Check output
- TSC (`npx tsc -b`): exited 0, no errors. (An earlier run hit a transient error in `src/history/VersionPages.tsx` owned by `w1-sonnet-b` / `T864`; after waiting, `npx tsc -b` passed cleanly.)
- TSC (test file):
  `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/pd-find-escape.spec.ts`
  exited 0, no errors.
- GUARDS (`npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`):
  ```
  Test Files  3 passed (3)
       Tests  33 passed (33)
  ```
- E2E (`scripts/test-slot.sh "PD-6" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/pd-find-escape.spec.ts tests/pv-find.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/PD-6'`):
  - `tests/pd-find-escape.spec.ts`: 2 passed, 0 skipped (2 new cases).
  - `tests/pv-find.spec.ts`: 11 passed, 0 skipped (matches `BASELINE.md`: 11 passed, 0 skipped).
  ```
  13 passed (1.4m)
  test-slot: 18:26:26 slot 1 released (PD-6) status=0
  ```

## Pictures (SHOTS)
- n/a (PD-6 Acceptance check does not ask for SHOTS).

## Mac-only check
- CLAIMED (Chromium only; native WebKit / built Mac app not checked here):
  - Hand-test line 5 (`PLAN-PD.md`): Type a word in the PDF find field, press Enter, then press Escape. Expect the marks and the typed word to go and, straight away, a thin focus ring round the page area (focus has left the find field); press the Down arrow: the pages scroll. If the caret is still blinking in the find field, focus stayed there (ledger PD-f).

## Document lines
- None (no product change).
