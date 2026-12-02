# MY21b (T444) -- Duplicate repairs from the Opus audit

## Changes
1. src/organization/duplicate.ts `duplicateEntry`: a fragment leaves `order` alone; the copy (section or fragment) is inserted right after the original in `entries`.
2. src/storage.ts `createProjectWithAssets` (browser branch only, plus a cast on one call): accepts PDFs (`application/pdf` goes to `putPdf`). `duplicateProjectWithAssets` now passes images, page copies and PDFs in one create call; `stagePdf` is no longer used there.
3. A PDF that cannot be read from the original's store is skipped (reference kept as the original has it); `duplicateProjectWithAssets` returns `{ project, missing }` and src/actions/defs/duplicate.ts (registered to this task) notifies "Duplicated -- these attachments were already missing ...: <names>.".

## Fail-first output
Fragment unit test (before fix):
 ❯ src/organization/duplicate.test.ts (5 tests | 1 failed) 244ms
     × copies a fragment right after the original and leaves a valid project 200ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/organization/duplicate.test.ts > duplicateEntry > copies a fragment right after the original and leaves a valid project
AssertionError: expected [Function] to not throw an error but 'Error: Project section order is inval…' was thrown

- Expected:
undefined

+ Received:

storage.test.ts browser PDF create (before fix): "Error: Only PNG and JPEG images are supported" (at Object.createProjectWithAssets).

duplicate.test.ts (before fix, new API): "TypeError: api.stagePdf is not a function" (PDF test) and "This PDF is not stored in this project." (missing-PDF test).

E2E fragment step before fix (slot 2): "Expected: 3  Received: 4" (row count after Duplicate).

## After
- vitest src/organization src/storage.test.ts: 71 passed, 2 failed; the 2 failures are src/organization/splitMerge.test.ts (comment anchors), not touched by this task.
- tests/my-duplicate.spec.ts: 3 passed (slot 2).
- tsc -b: no errors in files of this task (other errors are in src/research/*, other tasks).
- Audit probes: frag-probe pass; dup-probe pass; fail-probe case 2 (missing PDF) now makes the copy and names b.pdf. fail-probe case 1 replaces storage.stagePdf, which the action no longer calls, so it no longer exercises the path; superseded by the unit test "leaves no copy when the create step fails" and the storage test.

## Differences
- Return type of duplicateProjectWithAssets changed to { project, missing }.
- Any readPdf failure (not only "not stored") counts as missing.
- Native Rust path not run (create_project_with_assets already verifies PDFs per the audit).

## Repair 2, 2026-12-02 (Opus rejection, one required change)
Change: only a genuine "not stored" error counts as a missing PDF. A helper `isNotStored(error)` in src/organization/duplicate.ts matches the two messages ("This PDF is not stored in this project." browser, "This image is not stored in the project." native). Any other read error (for example "disk I/O error", hash or verify mismatch) is rethrown, so nothing is created and the error reaches the existing notice path.

Tests added in src/organization/duplicate.test.ts:
- "stops the copy when a PDF cannot be read for another reason" (readPdf throws "disk I/O error"; createProjectWithAssets must not be called and the error must pass on).
- "counts both not-stored messages (browser and native) as missing" (two PDFs, one browser and one native message; both named in `missing`, one create call).

Fail-first output (before the helper, `npx vitest run src/organization/duplicate.test.ts`):
 FAIL "stops the copy when a PDF cannot be read for another reason": expected the promise to reject with "disk I/O error" but it resolved; the copy was created with the PDF left out.
 The "both not-stored messages" test already passed before the fix, because the old code treated every failure as missing. It is kept as a guard that the new helper still names both messages.

After the fix:
- `npx vitest run src/organization src/storage.test.ts`: 73 passed, 2 failed. The 2 failures are src/organization/splitMerge.test.ts (comment anchors), another task.
- `npx tsc -b`: exit 0, no errors.
- Reviewer probe (node_modules/.cache/personal-word-beta/T444-review/review-probe.test.ts), run with the review config: 3 of 3 pass. Case B now reads: notice "disk I/O error", no copy made, the original still reads its PDF. The probe's "copy reads a.pdf" line reports "Cannot read properties of undefined" only because the copy does not exist, which is the intended result. Probes A and C print the same results as before.
- Browser e2e (tests/my-duplicate.spec.ts) not run for this repair (no browser run requested).

Difference from the brief: none in the change. The "both not-stored messages" test was already green before the fix (see above).
