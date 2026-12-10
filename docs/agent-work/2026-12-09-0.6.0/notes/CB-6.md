# CB-6 -- Three small test fixes (T598)

Worker: wk-CB-5 (haiku, low). Status: CLAIMED (in review when done runs).

## What changed
- `tests/my-multiselect-sidebar.spec.ts`: the test takes `testInfo`; the FP37 pictures save to `testInfo.outputPath("FP37-sidebar-<width>-<scheme>.png")` instead of `node_modules/.cache/personal-word-beta/fp/...`.
- `tests/readme-shots.spec.ts:270`: comment now reads "Settings, Appearance tab: appearance, palette, interface font."
- `tests/fp40-shots.spec.ts`: reads the version from `package.json` once (`APP_VERSION`, the file already imports `readFileSync`) and uses it in the two checks instead of "0.4.0".

## Fail-first (greps on the untouched tree)
- `grep -n "0\.4\.0" tests/fp40-shots.spec.ts` printed lines 31 and 38 (before the change).
- `grep -n "personal-word-beta/fp" tests/my-multiselect-sidebar.spec.ts` printed line 160 (before the change).

## Checks
- TSC: `npx tsc -b` exit 0 (log `node_modules/.cache/personal-word-beta/v6/CB-6-logs/tsc.log`).
- Greps after the change: both print nothing (the 0.4.0 lines now read the version; the fp path is gone).
- E2E: `tests/my-multiselect-sidebar.spec.ts tests/fp40-shots.spec.ts` with `FP40_SHOTS=1`: 13 passed, exit 0 (log `node_modules/.cache/personal-word-beta/v6/CB-6-logs/e2e.log`).
- Note: `package.json` says 0.5.0; the FP40 checks now follow it.

## Mac-only check
- None needed for these test files.

## Document lines
- None.
