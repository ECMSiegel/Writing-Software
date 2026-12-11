# AP-1 -- A project and a citation can carry the APA choice (T660) -- worker w1b2-ap (Sonnet)
Status: CLAIMED (in review). Nothing here is VERIFIED.

## What changed
- `src/research/types.ts`: `ResearchData.citationStyle?: "chicago" | "apa"` and `Footnote.narrative?: boolean`, each beside CH-1's fields with a one-line comment. CH-1's lines untouched.
- `src/model.ts` (`validateProject`): a present `citationStyle` that is not "chicago" or "apa" throws "Invalid research data."; a footnote `narrative` that is present and not a boolean throws "Invalid research note." Placed beside the `citationPolicy` and `form`/`locatorLabel` checks.
- `src/research/citationStyle.ts`: `citationStyleOf(data?: { citationStyle?: string })` returns "apa" only for the exact value `"apa"`; the workaround `| ResearchData` in its parameter type (and its comment) is gone.
- `src/layoutTraits.ts` (registered on T660 with `files add`): `projectLayout`'s argument is now `research?: { citationStyle?: string }` instead of `object`, and the "loosely typed" comment is removed. Behaviour is unchanged (the APA overlay is AP-8's).
- Tests: new `src/research/apaFields.test.ts` (10 cases: validate + JSON trip, browser-preview save/snapshot/restore, recovery journal, project archive write/read, `duplicateEntry` + `duplicateProject`, moving a section to another project via `importFragment` (flag travels, target's style unchanged, an APA target stays APA), `mergeMissingResearch` both directions, rejection of `"mla"` and `"yes"`, a plain project unchanged); `src/research/citationStyle.test.ts` (Chicago default, only the exact `apa` reads as APA); `src/model.test.ts` (`it.each` rejections for the style and the flag, one accepting case); `src-tauri/src/store.rs` test `apa_choice_and_narrative_flag_survive_save_snapshot_and_restart` (test code only, no non-test line changed; the diff has one hunk, 60 insertions, 0 deletions from me, inside `mod tests`).
- Copy paths checked, none drops the fields: `duplicateEntry` (`structuredClone(note)`), `importFragment` (`{ ...old, id }`), `mergeMissingResearch` (`...a`), the Markdown bundle import (`...emptyResearch()` plus footnotes only: the bundle carries no style, so a bundle project is Chicago, as before), the archive writer and reader (whole project JSON). No "stop and ask" condition met.

## Fail-first
- `npm test -- src/research/apaFields.test.ts` on the tree before the product edits: `Tests  3 failed | 7 passed (10)`. The three: `citationStyleOf(copy.research)` expected 'apa' got 'chicago'; `validateProject` with `citationStyle: "mla"` did not throw; `validateProject` with `narrative: "yes"` did not throw. The 7 route tests passed already, as the card expects (unknown keys ride through); they are guards against a future route that copies by name. Log: `node_modules/.cache/personal-word-beta/v6/AP-1-logs/failfirst.log`.
- The new `src/model.test.ts` cases were written after the product edit and ran only green; the same two rejections were seen failing in `apaFields.test.ts` above.
- Rust: first run asserted a deliberately wrong value (`citationStyle == "chicago"`): `assertion left == right failed: FAIL-FIRST: deliberately wrong left: "apa" right: "chicago"`, `1 failed` (log `cargo-failfirst.log`). Then corrected. The test also has a control (a copy with `citationStyle` removed no longer equals the research).

## Checks (run after the change)
- TSC: `npx tsc -b` exits clean, no output (the earlier `src/research/pdf/documentText.ts` error from another worker had gone by the last run).
- UNIT: `npm test -- src/research/apaFields.test.ts src/research/citationStyle.test.ts src/model.test.ts src/organization src/betaDurability.test.ts src/export/chicagoUnchanged.test.ts`: 14 files, 266 tests passed. Log `unit.log`.
- Chicago snapshot (Decision 20): passed; `git status --short src/export/__snapshots__` shows nothing. This card changes no export code.
- CARGO (slot 1, `scripts/test-slot.sh --slot1 T660 -- cargo test --locked --offline --manifest-path src-tauri/Cargo.toml --jobs 1 -- --test-threads=1`): `test result: ok. 161 passed; 0 failed; 2 ignored` (first full cargo run since ED-4's `search.rs` change: no failure there). `apa_choice_and_narrative_flag_survive_save_snapshot_and_restart ... ok`. Log `cargo.log`.

## Differences between card and code
- Card says the Rust test "restores a snapshot". Code says: the Rust store has `snapshot` and `version` only; a restore is the app saving the snapshot's project as a new revision. The test does exactly that (snapshot, save a later revision without the choice, read the snapshot, save it back as a newer revision, restart, compare). `src-tauri/src/store.rs`, test beside `chicago_source_fields_survive_save_snapshot_and_restart`.
- Card lists `src/model.test.ts` "beside the `citationPolicy` cases"; done there. The recovery journal is TypeScript (`src/save-queue.ts`), as CH-1 found; covered in `apaFields.test.ts`.
- `src/layoutTraits.ts` was not on the card's file list; added with `files add` (accepted) because the Wave 0 loose typing comment named this card.
- Observation, not a defect of this card: `mergeMissingResearch` with no current research (`current` undefined) uses an empty record, so the snapshot's `citationStyle` is not carried; the current project's own choice always wins. Restoring a passage into a project that has no research at all therefore leaves it on Chicago.

## Chicago output lines
None.

## Screenshots
None (no visible work).

## Mac-only check
- On the Mac app: open a project saved by 0.5.0 and confirm it opens unchanged. The native SQLite round trip of the two new fields is covered by the Rust test only; Chromium and Vitest do not prove it. Nothing visible changes in this card.

## Document lines
- `docs/architecture.md`: "`research.citationStyle` (`"chicago"` or `"apa"`; absent means Chicago) and a footnote's `narrative` flag (APA only; absent or false means parenthetical) are optional. They ride through saves, snapshots, journals, archives, duplicates, moving a section and restoring a passage unchanged; an older build opens such a project and ignores them."
- `docs/limitations.md`: nothing for this card (no behaviour is visible until later cards use the fields).
