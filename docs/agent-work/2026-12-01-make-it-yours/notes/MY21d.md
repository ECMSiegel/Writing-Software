# MY21d (T463) -- Duplicate: a missing page copy is skipped and named

## Failing run (before the fix)
Command: npx vitest run src/organization/duplicate.test.ts
The two new tests fail; the third new test (other read error still stops the copy) already passes, as it should, because it guards existing behaviour.

```
 ❯ src/organization/duplicate.test.ts (12 tests | 2 failed) 42ms
     × skips a saved page copy that is not stored and names it 5ms
     × names a missing PDF and a missing page copy together 2ms

 FAIL  src/organization/duplicate.test.ts > duplicateProject > skips a saved page copy that is not stored and names it
Error: This source page copy is not stored in the project.
 ❯ src/organization/duplicate.ts:171:16

 FAIL  src/organization/duplicate.test.ts > duplicateProject > names a missing PDF and a missing page copy together
Error: This source page copy is not stored in the project.
 ❯ src/organization/duplicate.ts:169:13

 Test Files  1 failed (1)
      Tests  2 failed | 10 passed (12)
```

## Cause
The browser store's page-copy read (src/storage.ts:253) throws "This source page copy is not stored in the project.", which is not in NOT_STORED_MESSAGES, so the whole duplicate failed. The native read_asset path (src-tauri/src/store.rs:457) says "This image is not stored in the project.", which is already in the list.

## Change
- src/organization/duplicate.ts: added "This source page copy is not stored in the project." (the browser store's message, src/storage.ts:253) to NOT_STORED_MESSAGES. Page-copy reads now catch a genuine not-stored error, skip that copy, and push the source title into `missing`, exactly as PDFs do. Any other error still rethrows, so the copy stops and nothing is created.
- src/organization/duplicate.test.ts: three new tests (a: page copy skipped and named; b: PDF and page copy both named; c: other read error stops the copy).
- The notice in src/actions/defs/duplicate.ts already says "these attachments" without naming a kind, so it covers both kinds with no change.

## Passing checks (after the fix)
- npx vitest run src/organization/duplicate.test.ts: Test Files 1 passed; Tests 12 passed (12).
- npx vitest run src/organization src/actions: Test Files 13 passed; Tests 106 passed (106).
- npx tsc -b: exit 0, no output.
- scripts/test-slot.sh "T463 MY21d" (slot 2): tests/my-duplicate.spec.ts, 5 passed (19.5s); log line "slot 2 released (T463 MY21d) status=0".

## Plan differences
- None. The task's page-copy name is the source title (the page copy has no file name). Not decided by the plan; noted for the reviewer.
- No visible UI change, so no screenshots.

## Opus review, 2026-12-02

APPROVED (Opus review 2026-12-02). Native check: on the desktop, storage.readPageCopy (src/storage.ts:240) calls the Rust read_asset command, whose missing-row error is "This image is not stored in the project." (src-tauri/src/store.rs:457); Tauri rejects with that plain string and isNotStored uses String(error), so it already matched NOT_STORED_MESSAGES before this change. The new entry covers the browser preview wording (src/storage.ts:253). So the fix works in both stores. Native create with a missing page copy is safe: Rust commit only demands entry images (store.rs:547-556), write_attachments skips missing rows (store.rs:412-421), and requireSourcePageCopies (src/storage.ts:57-71) only checks assets that are present. Other read errors still rethrow, so createProjectWithAssets is never called (test c guards it). Tests a and b were seen failing (notes) and fail if the list entry or the catch is removed; tsc clean in these paths (only error is src/organization/selection.test.ts, another task); vitest duplicate 12/12. Naming by source title is right (a page copy has no file name). Notes, not required: (1) no unit test feeds the native shape (a rejected plain string "This image is not stored in the project.") through readPageCopy; one more case would pin it. (2) A source with an empty title would add "" to the notice; a fallback such as the URL could be a later polish.
