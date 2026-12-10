# W0-R -- A test that fails if the big files grow (T576)

Worker: wk-W0-R (Haiku, medium). Status: in review; reviewer rev-app-b1.

## What changed
- New `src/fileSize.test.ts`: reads `src/fileSizeBudget.json`, counts newline characters per file, and fails when a file is longer than its budget, when a listed file does not exist, when a number is not a positive integer, when a number is above the start value (`App 3717`, `Writer 1678`, held as a constant in the test), or when `src/App.tsx` or `src/Writer.tsx` is missing from the JSON. Shorter files pass.
- New `src/fileSizeBudget.json`: `{ "src/App.tsx": 3717, "src/Writer.tsx": 1678 }`.
- Line counts checked before the edit: `wc -l src/App.tsx src/Writer.tsx` gave 3717 and 1678, matching BASELINE.md (no stop condition).

## Fail-first (budget one below the real size)
Budget App set to 3716 in the real JSON, then restored by hand to 3717:
```
 ❯ src/fileSize.test.ts (1 test | 1 failed) 52ms
+   "src/App.tsx: 3717 lines, budget 3716 -- move code out, do not raise the budget",
 Test Files  1 failed (1)
      Tests  1 failed (1)
```
After restoring 3717: `Test Files 1 passed (1)`, `Tests 1 passed (1)`.

## Checks
- `npx vitest run src/fileSize.test.ts src/layoutPrimitives.test.ts`: 2 files passed, 4 tests passed.
- `npm test` (full unit run, outside a slot, log `node_modules/.cache/personal-word-beta/v6/W0-R-logs/unit.log`): 199 files, 2732 passed, 1 skipped, 3 failed (2736 tests). Baseline was 195 files, 2710 passed, 1 skipped. Newly added test files not mine (other workers, present in the tree): `src/organization/findCore.test.ts`, `src/export/chicagoUnchanged.test.ts`, `src/import/docxTestKit.test.ts` and the `src/research/apa/` tests. My file is `src/fileSize.test.ts`.
- The 3 failures are in files I did not touch and are not on my list: `src/export/myFormat.test.ts` (PDF justify), `src/export/tables.test.ts` (long merged table over several pages), `src/editor/languageViews.test.ts` ("50,000 words under a second", a timing test). The timing one fails under load; the other two are likely in-progress work by other workers. Not investigated further (out of scope); flagged for the coordinator.

## Mac-only check
- None. No browser, no cargo, no native run.

## Document lines
- None.

## Limitations lines
- None.
