# CB-15b -- A refused import leaves no empty project and no "Project folder cannot be opened" row (T748)

## Cause
`Store::commit` in `src-tauri/src/store.rs` (the one path `create_project_with_assets` uses) called `self.connect(&id, true)` first. That makes the project folder, `attachments/` and an empty `project.sqlite3`. Only after that did the transaction check that every picture the text names was supplied, and that the section order and entries agree. When one of those checks refused the project, the transaction rolled back but the folder and the empty database stayed. `list()` then reports that folder as damaged ("Project folder cannot be opened" under NEEDS ATTENTION), and the id was blocked (the `already exists` check looks only for the database file).

## Fix (check before creating; nothing is ever deleted)
In `commit`, when `create_only` is true, a block runs before `connect()`: pictures named by the entries must all be among the uploads; entry ids must be complete and unique against the header; the section order must match the sections exactly. The messages are the same ones the transaction used (picture message word for word). The transaction keeps its own checks (still needed for saves of existing projects). No folder is removed, no saved-data name changed, a successful import writes exactly what it wrote.
Folders already left behind by older runs are not touched (the app never erases a project folder); I did not look at any real data.

## Tests (isolated `tempfile` storage only)
Edited the two existing tests so they assert the wanted behaviour:
- `store::tests::backup_project_json_without_its_uploads_is_refused_for_images_but_not_for_pdfs` (CB-15's test, which had pinned the defect): after the refusal, no folder exists, `list()` has no damaged row, and the SAME id is then created successfully once the picture is supplied (replaces the old "retry is refused with already exists" assertion).
- `store::tests::new_project_and_its_assets_commit_together`: a project with a broken section order leaves no folder and no damaged row.

### Fail-first (untouched product code, log `node_modules/.cache/personal-word-beta/v6/CB-15b-logs/failfirst.log`)
```
thread 'store::tests::backup_project_json_without_its_uploads_is_refused_for_images_but_not_for_pdfs' panicked at src/store.rs:1936:9:
a refused import leaves no folder
thread 'store::tests::new_project_and_its_assets_commit_together' panicked at src/store.rs:1910:9:
failed creation leaves no folder
test result: FAILED. 0 passed; 2 failed; 0 ignored; 0 measured; 268 filtered out
```

## Check output
- CARGO (`scripts/test-slot.sh --slot1 T748 -- cargo test --locked --offline ...`, log `CB-15b-logs/final.log`): `test result: ok. 273 passed; 0 failed; 2 ignored`.
- TSC: `npx tsc -b`, no output.
- UNIT(src/native src/storage.test.ts src/projectArchive.test.ts): 8 files, 95 tests passed.
- No TypeScript line changed: the browser-preview store already refuses before writing the project row (`src/native/restore.test.ts` covers it).

## Difference between card and code
None that changes the work. The card says the caller is TypeScript `createProjectWithAssets`; the cause is wholly in Rust `commit`. A source PDF or saved page copy that is named but not supplied is still accepted by Rust (as CB-15 recorded); not changed (that would change what a successful import writes).

## Mac-only check
In the Mac app, Import project with a `project.json` that names a picture (a copy of a backup folder's, never the real one). Expected: refused with "An image in this edit is missing ...". The Projects page shows no new "Project folder cannot be opened" row, and no new folder appears in the projects folder. Then import a complete copy of the same project (with its picture); expected: it opens. Not run here (no app).

## Document lines
None.
