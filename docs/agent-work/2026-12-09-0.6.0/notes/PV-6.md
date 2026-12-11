# PV-6 -- Highlights survive every save path (a test for each) (T702)

No product code changed by this card; tests only. All storage is in-memory (browser-preview fakes) or a `tempfile` directory.
Note: `src-tauri/src/store.rs` also holds CB-15b's (T748) product change from earlier in this batch; PV-6 added only the `#[cfg(test)]` function and its helper.

## What was added
- `src/research/pdf/highlightPersistence.test.ts` (new, 10 cases, one per save path, each deep-equals the two highlights afterwards).
- `src-tauri/src/store.rs`, tests module only: helper `research_with_highlights()` and test `highlights_survive_save_load_snapshot_and_incremental_save`, placed before `library_properties_and_values_round_trip_byte_for_byte` (after the two `owner_fields_survive_*` tests).

## Which case covers which path
| Case | Path | Store | Status |
|---|---|---|---|
| (a) | save then load | browser preview | CLAIMED |
| (b) | incremental save (one changed entry, header carries research) then load | browser preview | CLAIMED |
| (c) | automatic recovery version (`storage.version(id, "1", true)` after a second revision) and named snapshot | browser preview | CLAIMED |
| (d) | snapshot restore: `mergeMissingResearch` with a current research that lost its highlights, and with one that has them (no doubling) | pure function | CLAIMED |
| (e) | `duplicateProject` and `duplicateProjectWithAssets` keep them, same PDF `assetId` | pure function with fake api | CLAIMED |
| (f) | `duplicateEntry` keeps them | pure function | CLAIMED |
| (g) | `mergeSourceFields` (never touches `pdf` or `highlights`), the app's recomposition `{...research, sources}`, `applyZoteroOutcome`, and a source whose PDF reference is dropped: array unchanged, `highlightsFor` still returns them | pure functions | CLAIMED |
| (h) | `.json` archive: `createProjectArchive` then `readProjectArchive` | pure | CLAIMED |
| (i) | a plain project JSON (a backup's `project.json`) passes `validateProject` and keeps them | pure | CLAIMED |
| (j) | Markdown bundle: export then import gives a new project with NO `highlights` key and does not throw (known limit: the bundle carries `research.footnotes` only; `markdownBundle.ts` writes no `research` on export, so the "stop and ask" condition is not met) | pure | CLAIMED |
| Rust | full save, `read`, `load`, named snapshot (`version(..., false)`), history versions (`version(..., true)`), the `project.json` mirror, incremental `save_changes` with unchanged header `extra`, then a fresh `Store` (restart) | native SQLite store | CLAIMED (cargo only; not the Mac app) |

No path was found that drops or rewrites `highlights`. Not covered: Zotero/CSL import beyond `applyZoteroOutcome`, the copy-section-to-another-project path (`copySection` in `src/organization/operations.ts` clones the target's own research, so the target keeps its highlights; not asserted), real IndexedDB, the Mac web view.

## Fail-first
The tests pass on the untouched tree by design (the data rides through untouched code). To prove they can fail, doctored copies outside the shared tree:
- TS: a copy at `node_modules/.cache/personal-word-beta/v6/PV-6-scratch/doctored.test.ts` (own vitest config; expected `highlights` changed to `[]`, and (j)'s `toBeUndefined()` to `toHaveLength(2)`): `Test Files 1 failed (1) / Tests 10 failed (10)`, for example `AssertionError: expected [ { …(12) }, { …(12) } ] to deeply equal []` in (a) to (i), and `AssertionError: Target cannot be null or undefined.` in (j). Log: `PV-6-scratch/doctored.log`.
- Rust: a copy of the crate at `PV-6-scratch/crate` (source copied, shared `target` dir reused through `CARGO_TARGET_DIR`; the doctored line expects the research after the restart to be `{"highlights":[]}`). Log `node_modules/.cache/personal-word-beta/v6/PV-6-logs/doctored.log`:
  `thread 'store::tests::highlights_survive_save_load_snapshot_and_incremental_save' panicked at src/store.rs:2773:9: ... left: Object {... "highlights": Array [Object {... "id": String("h1") ...` / `right: Object {"footnotes": Array [], "highlights": Array [], ...}` and `test result: FAILED. 0 passed; 1 failed`. (The first attempt, `doctored-first-attempt.log`, only failed to compile because the copy lacked `tests/fixtures`; the fixtures were then copied beside it.)
  The real test also holds a control: a research object with its `highlights` removed differs from what was loaded.

## Check output
- TSC: `npx tsc -b`, no output.
- UNIT: `npm test -- src/research/pdf/highlightPersistence.test.ts src/projectArchive.test.ts src/organization/duplicate.test.ts src/storage.test.ts`: 4 files, 77 tests passed.
- CARGO (`scripts/test-slot.sh --slot1 T702 -- cargo test --locked --offline ...`, log `PV-6-logs/final.log`): `test result: ok. 274 passed; 0 failed; 2 ignored` (273 from CB-15b's run + this card's 1). The new test alone: `PV-6-logs/new.log`, 1 passed.

## Difference between card and code
- Card says `mergeMissingResearch` is in `src/organization/operations.ts`-adjacent "operations"; it is `src/organization/operations.ts:85`, already unions highlights by id (PV-5). Fine.
- Card step 2(c) says the incremental case `storage.save` twice; the browser store keeps one whole-project blob, so (b) shows the browser path, and the real incremental (entries stored separately) is the Rust test.
- Card puts the Rust tests "next to `owner_fields_survive_*`, `:2482` and `:2512`"; lines had moved (about `:2660`).

## Mac-only check
None needed for the unit tests. Hand check in the Mac app: highlight two phrases in a PDF; make a snapshot; edit and wait for the autosave; quit and reopen the app; open the PDF: both highlights are drawn. Open History, restore the snapshot: highlights still there. Not run here (no app).

## Stray folders (my slip, for the coordinator)
A mistyped unquoted shell path made empty scratch folders named `Processor/` and `Projects/` in the project root (a copy of the crate and its scratch parents, nothing else; untracked), and no data outside. I did not remove them (no `rm -rf`). They can be deleted: `Processor/` and `Projects/` at the project root. Older stray folders named `-`, `13`, `Word` in the project root and `/Users/ethansiegel/Local` are from earlier sessions (dated Dec 1 and Dec 3), not mine.

## Document lines
`docs/limitations.md`: "Highlights are not part of a Markdown bundle: exporting and importing a bundle drops them. The project .json, backups, copies and snapshots keep them."
