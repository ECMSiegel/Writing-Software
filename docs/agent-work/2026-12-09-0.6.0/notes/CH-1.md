# CH-1 -- Projects keep new source details (T659) -- worker w1b1-ch1 (Sonnet)
Status: CLAIMED (in review). Nothing here is VERIFIED.

## What changed
- `src/research/types.ts`: `creatorRoles` constant; `SourceCreator.organization?`, `.abbreviation?`; the 17 optional `Source` fields of the contract (`articleNumber, reportNumber, genre, medium, duration, archive, archiveLocation, unpublished, eventPlace, eventDate, section, periodicalKind, status, originalDate, season, episode, changesOverTime`) plus `notInZotero?`; `Footnote.locatorLabel?`; `ResearchData.zoteroVersion?`. All optional, names exactly as in the CH Interfaces table.
- `src/model.ts` (`validateProject`): the new string keys join the plain-string list; booleans `unpublished, changesOverTime, notInZotero`; `periodicalKind` must be "newspaper" or "magazine"; creator `suffix` (was unchecked), `abbreviation` (string), `organization` (boolean); `zoteroVersion` finite number; `locatorLabel` string. Errors: "Invalid research source." for source and creator fields, "Invalid research data." for `zoteroVersion` and `locatorLabel`. A project with none of the new fields still validates.
- `src/research/sourceMerge.ts`: `SOURCE_IMPORT_FIELDS` gains the 17 fields (not `notInZotero`, which stays refused).
- `src/research/CslImportPreview.tsx` (card allowed it only if it holds a table of names): it does, `fieldLabels: Record<SourceImportField, string>`, so TSC required 17 new labels there. Added, nothing else touched.
- New: `tests/fixtures/chicago-source-fields.json` (a bare project: one section entry with two footnote marks, 11 sources one per kind, every new field used, creators with `organization`/`abbreviation`/`suffix`, two footnotes with `locatorLabel`, `research.zoteroVersion` 4821), `src/research/sourceFields.test.ts`.
- Tests added: `src/model.test.ts` (after the additive-source tests), `src/research/sourceMerge.test.ts`, `src-tauri/src/store.rs` test `chicago_source_fields_survive_save_snapshot_and_restart` (placed right after `extended_project_metadata_survives_save_and_restart`; no non-test line changed).

## Fail-first
- `npm test -- src/model.test.ts` on the untouched model: `Tests  25 failed | 97 passed (122)` (every "rejects a malformed new source detail ..." case, the three "rejects a malformed footnote locatorLabel / zoteroVersion" cases: `AssertionError: expected [Function] to throw an error`). After the change all pass.
- `npm test -- src/research/sourceMerge.test.ts` before the change: `TypeError: Unsupported source import field: articleNumber` (the new copy test). After: passes; `notInZotero` is in the refused-token list and is refused.
- `sourceFields.test.ts` routes (JSON trip, browser-preview save + snapshot + restore + history, recovery journal, duplicate, archive write/read, Markdown export): these PASSED before the change, as the card says (unknown keys already ride through). Only the merge route failed first (same `Unsupported source import field` error, 1 failed | 9 passed). Doctored copy: the test "the comparison is not vacuous" deletes every new key from a copy and shows `newDetails` and `research` no longer equal the fixture's; that test passes, so the comparison can fail.
- Rust test: also passes on the untouched Rust (no product change). Its control removes `originalDate` from the reloaded project and asserts the research value then differs.

## Checks (all run after the change)
- TSC: `npx tsc -b` exits 1 with errors ONLY in files I do not hold: `src/editor/pagePlanner.ts(107)` `limitOf` unused; `src/editor/pageUnits.test.ts(253,254)` `findLastIndex`; `src/export/typst/data.test.ts(26,176)`. None in model, research, or my tests. Log: `node_modules/.cache/personal-word-beta/v6/CH-1-logs/tsc.log`.
- UNIT: `npm test -- src/model.test.ts src/research/sourceMerge.test.ts src/research/sourceFields.test.ts src/betaDurability.test.ts src/storage.test.ts src/projectArchive.test.ts src/organization/duplicate.test.ts`: 7 files, 230 tests passed. Also `npm test -- src/export/chicagoUnchanged.test.ts src/research`: 421 passed, 1 failed (`endnoteImport.test.ts` "flood of '< ' inside a title", CPU time ratio 8.1x, a timing test that fails when the Mac is busy); re-run alone: 12 passed. The Chicago snapshot test passed (this card adds optional fields only, no output change).
- CARGO (slot 1, `scripts/test-slot.sh --slot1 T659 -- cargo test --locked --offline ...`): 159 passed, 1 failed, 2 ignored. My test: `store::tests::chicago_source_fields_survive_save_snapshot_and_restart ... ok`. The one failure is `search::tests::snippet_starts_and_ends_on_whole_words` (panicked at `src-tauri/src/search.rs:309`); `src-tauri/src/search.rs` has uncommitted edits by another worker (`git diff --stat` shows 20 insertions, 4 deletions) and I changed no Rust product line, so it is theirs. Log: `CH-1-logs/cargo.log`.
- E2E: `tests/research.spec.ts tests/zotero.spec.ts`, 23 passed, none skipped (`CH-1-logs/e2e.log`).

## Differences between card and code
- Card says `store.rs` test goes "after :2091" and the journal might be in Rust. Code says: the test now sits near line 2165-2190 (file grew); the recovery journal is in TypeScript (`src/save-queue.ts`, `SaveQueue.enqueue` writes it, `recover` reads it), not Rust. So step 5 was done in TS: the journal route in `sourceFields.test.ts` writes with `SaveQueue.enqueue` and reads with `recover(null, journal, id)` and asserts the research value equal. The Rust test therefore covers save, snapshot and restart only. No stop needed; the "default if unanswered" was not used.
- Card says `src/research/operations.ts`-style Model chain is `types.ts/model.ts`; no difference found for this card.
- `CslImportPreview.tsx` did hold a name table (see above).
- Fixture shape: a bare project (not a `{initial:...}` wrapper); the Rust test loads it with `include_str!` and `Project` deserialises it and re-serialises byte-equal.

## Chicago output lines
None. Only optional fields were added; no formatting code was touched. `chicagoUnchanged.test.ts` passed.

## Screenshots
None (no visible work).

## Mac-only check
- On the Mac app: open a project saved by 0.5.0 and confirm it opens; then confirm the native SQLite store round trip of the new fields is covered only by the Rust test (Chromium and Vitest do not prove it). Nothing visible changes in this card, so no hand-test needs a screen beyond "an old project still opens".

## Document lines
- `docs/architecture.md`: "Source records may carry these optional details: article number, report number, genre, medium, duration, archive and archive location, unpublished, event place and date, section, newspaper-or-magazine, status, original date, season, episode, changes-over-time and not-in-Zotero. Group authors carry `organization` and `abbreviation`. Footnotes may carry `locatorLabel`; the research data may carry `zoteroVersion`. All are optional and ride through saves, snapshots, journals, archives and duplicates unchanged."
- `docs/limitations.md`: nothing to add or remove for this card (no behaviour is visible until later cards use the fields).
