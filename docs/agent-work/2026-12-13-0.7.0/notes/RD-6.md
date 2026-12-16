# RD-6 — More reading fonts in Read

Status: **CLAIMED**

## What changed
- `src/app/ReadView.tsx`:
  - Imported `useDocumentFontOptions` from `../fonts/registry`.
  - Appended `{ value: "Times New Roman, serif", label: "Times New Roman" }` to Read's Font dropdown options, followed by one option per `useDocumentFontOptions()` family (deduplicated case-insensitively against already-listed labels, with quotes stripped from the family name as `documentFontStack` does: `` `"${family.label.replace(/["']/g, "")}", serif` ``).
  - Preserved unknown stored `reader.font` values: if `reader.font` matches no option in the list, pushed `{ value: reader.font, label: reader.font }`.
- `tests/rd-controls.spec.ts`:
  - Added `RD-6: Read Font menu offers Times New Roman and preserves an unknown stored font` (checks `Times New Roman` option, applies it, verifies `--document-font` contains `Times New Roman`, seeds an unknown stored font `"Palatino Custom, serif"` in `personal-word.reader`, reloads, and verifies it stays visible on the trigger and in the menu).
  - Added `RD-6 shots: Read Font menu open at 2560 x 1415 and 1240 x 840, light and dark` (4 shots).

## Fail-first evidence
Log: `node_modules/.cache/personal-word-beta/v7/RD-6-logs/fail-first.log`
Ran `tests/rd-controls.spec.ts -g "RD-6:"` on the untouched tree (`RD-6-ff`):
```text
Error: expect(locator).toBeVisible() failed
Locator: getByRole('listbox', { name: 'Font' }).getByRole('option', { name: 'Times New Roman', exact: true })
Expected: visible
Error: element(s) not found
1 failed
```

## Checks run
- **TSC**: `npx tsc -b` -> exit 0 (0 errors).
- **Spec type-check**: `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/rd-controls.spec.ts` -> exit 0 (0 errors).
- **BUDGET + GUARDS + RATCHET**: `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/fileSize.test.ts` -> 5 test files passed, 38 tests passed (0 failed, 0 skipped).
- **E2E (final build, log: `node_modules/.cache/personal-word-beta/v7/RD-6-logs/e2e.log`)**:
  `scripts/test-slot.sh "RD-6" -- bash -c 'mkdir -p node_modules/.cache/personal-word-beta/v7/RD-6-logs && npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/rd-controls.spec.ts tests/fb-paged-read.spec.ts tests/popover-bounds.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/RD-6 | tee node_modules/.cache/personal-word-beta/v7/RD-6-logs/e2e.log; exit ${PIPESTATUS[0]}'`
  ```text
  29 passed (49.6s)
  ```
  Per-file counts (0 skipped, matching BASELINE):
  - `tests/rd-controls.spec.ts`: 19 passed, 0 skipped (17 from RD-5 + 2 new RD-6 cases:
    1. `RD-6: Read Font menu offers Times New Roman and preserves an unknown stored font`
    2. `RD-6 shots: Read Font menu open at 2560 x 1415 and 1240 x 840, light and dark`)
  - `tests/fb-paged-read.spec.ts`: 2 passed, 0 skipped (BASELINE: 0 skipped).
  - `tests/popover-bounds.spec.ts`: 8 passed, 0 skipped (BASELINE: 0 skipped).

## Pictures inspected
Saved under `node_modules/.cache/personal-word-beta/v7/RD-6/rd-controls-RD-6-shots-Rea-43fe7-d-1240-x-840-light-and-dark/`:
1. `rd6-font-menu-2560x1415-light.png` & `rd6-font-menu-2560x1415-dark.png` (`2560 x 1415`, Read Page view, light/dark): Opened Read's Font menu. Question: Does the Font menu list `Times New Roman` cleanly without covering adjacent controls on the row? **Yes** — `Interface font`, `System sans`, `Georgia`, `Monospace`, and `Times New Roman` are all crisp and legible, and no adjacent control on the row is covered.
2. `rd6-font-menu-1240x840-light.png` & `rd6-font-menu-1240x840-dark.png` (`1240 x 840`, Read Page view, light/dark): Opened Read's Font menu. **Yes** — all five options are crisp and legible in both light and dark.

## Mac-only check
Read > Font lists the Mac's installed families (from `useDocumentFontOptions()`), and choosing one draws the paper in it. (Browser preview has no system font list, so only the built-in 5 + unknown stored font fallback are exercised in Chromium.)

## Document lines
- Read's Font menu offers `Interface font`, `System sans`, `Georgia`, `Monospace`, `Times New Roman`, and any added or installed document font families, while keeping any previously stored custom font value visible.
