# PJ-7 notes (T902, take-over by w1b-gemini-c)

## What changed
- `src/library/PropertyEditor.tsx`: changed the filter-mode dialog title and input `aria-label` from `` `Filter ${columnName ?? "column"}` `` to `` `Filter by ${columnName ?? "column"}` ``.
- `tests/my-columns.spec.ts` (lines 76, 77, 274, 275, 284) and `tests/my-columns-shots.spec.ts` (lines 59, 60): updated by `w1-hydrogen-d` prior to release to expect `"Filter by Status"` and `"Filter by Edited"`.
- Verified `Filter Name|Filter Status|Filter Edited` has no remaining occurrences in `src` or `tests`.

## Fail-first
Not run in this seat: cannot open ports 1420/1421 for browser tests (`Timed out waiting 60000ms from config.webServer` seen on `T887`; not retried per seat rules).

## Checks
- `npx tsc -b`: exit 0, no output.
- `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` (GUARDS): `Test Files  3 passed (3)`, `Tests  33 passed (33)`.
- Tests tsc (`npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/my-columns.spec.ts tests/my-columns-shots.spec.ts`): 1 pre-existing error at `tests/my-columns.spec.ts:171` (`'rowNames' is declared but its value is never read`, TS6133); 0 errors in PJ-7 lines.
- E2E (`scripts/test-slot.sh "PJ-7" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/my-columns.spec.ts tests/ob-outline.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/PJ-7'`): outstanding (cannot open ports 1420/1421 for browser tests in this sandbox).

## Pictures
None required.

## Mac-only check
Open the Projects page, right-click Status or Edited column header and choose Filter: dialog title and input label read "Filter by Status" / "Filter by Edited".

## Document lines
none.

## For the coordinator
Cannot open ports 1420 or 1421 for browser tests in this sandbox; all non-browser steps (`PropertyEditor.tsx` edit, `TSC`, `GUARDS`, test-file `tsc`, `notes/PJ-7.md`) are complete. Handing off `T902` for the E2E run.

## Progress
Handed off by `w1b-gemini-c`: code and test edits complete, `TSC` and `GUARDS` pass; only `E2E(tests/my-columns.spec.ts tests/ob-outline.spec.ts)` remains.
- T902 progress: fail-first run in flight with PropertyEditor.tsx TEMPORARILY reverted to 'Filter ${columnName}'; successor must restore 'Filter by ${columnName ?? "column"}' (two places).
- Restored 'Filter by' in PropertyEditor.tsx after the build.

## Repair/take-over by w1c-sonnet-a: browser steps done
- Fail-first: PropertyEditor.tsx temporarily back to `Filter ${columnName}` (restored afterwards by hand), tests/my-columns.spec.ts run alone (log PJ-7-logs/failfirst.log): `2 failed  17 passed (3.3m)` (the two cases that name "Filter by Status"/"Filter by Edited").
- Green: tests/my-columns.spec.ts tests/ob-outline.spec.ts tests/my-columns-shots.spec.ts (log PJ-7-logs/pass.log): `3 skipped  35 passed (41.1s)` (the 3 skips are picture cases of my-columns-shots, which skip unless its switch is set; not checked against BASELINE.md).
- Code in PropertyEditor.tsx is as the Gemini seat left it (both strings read "Filter by").
