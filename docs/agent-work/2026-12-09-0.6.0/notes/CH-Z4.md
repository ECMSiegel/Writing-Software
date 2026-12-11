# CH-Z4 -- Applying a Zotero refresh (T691) -- b4-chz4 (Sonnet)
Status: CLAIMED (in review). Nothing here is VERIFIED. Nothing ran against a real Zotero.

## What changed
- New `src/research/zoteroApply.ts`: `applyZoteroOutcome(research, zotero)`. Mode "unchanged" returns the same object. Otherwise: sets `zoteroVersion` when the outcome carries a version, sets `notInZotero: true` on `removedSourceIds`, deletes the flag on `backSourceIds` (only if set). Ids that are not sources are ignored. Never removes a source, note or footnote; input is not mutated.
- New `src/research/zoteroApply.test.ts` (6 tests): the three effects; a cited source stays present, cited and still prints; `validateProject` accepts the result; "unchanged" returns the same object; no version in the outcome keeps the old one; input untouched and unknown ids ignored.
- `src/App.tsx` (`confirmSourceImport`, after CB-11 was approved; re-read before editing): the preview state type gained `zotero?: ZoteroImportResult["zotero"]` (the preview already carries it at run time because `ResearchAside` spreads the result); `nextResearch` is `applyZoteroOutcome(merged, result.zotero)` when the preview has an outcome, before `validateProject`; a Zotero outcome that marks or unmarks sources (`zoteroMarks`) counts like `updates.length` for the safety-snapshot rule, for the "nothing chosen" early return, and for the notice text. The version is set only in `confirmSourceImport`, so Cancel leaves it as it was. 2 import lines added. `src/App.tsx` is 2602 lines; budget 2699 (RATCHET passes).

## Fail-first
`npm test -- src/research/zoteroApply.test.ts` before `zoteroApply.ts` existed: `Test Files  1 failed (1) / Tests no tests` (the import of `./zoteroApply` could not be resolved). A first run of the finished code also failed 2 of 6 only because my test fixture used object authors (this model's authors are strings); fixed the fixture, not the code.

## Checks
- UNIT `src/research/zoteroApply.test.ts src/model.test.ts`: 2 files, 148 passed.
- RATCHET `src/fileSize.test.ts`: passes (3 files, 150 tests with the two above).
- TSC `npx tsc -b`: my files clean. It reports 2 errors in `src/editor/FootnoteArea.test.ts` (`newEntry` not exported from `../model`; `CitationPart[]` vs string). That file belongs to b4-cb14 (T655, CB-14), not mine; not touched.
- E2E: see the end of this file.

## Chicago output lines
None.

## Differences between card and code
- Card says `confirmSourceImport` is at `:1704-1756`; it is the same function, now at `src/App.tsx:1704` (after CB-11). No stop condition met.
- The review panel (`CslImportPreview.tsx:110`) keeps its "Add sources" button disabled when no source is chosen and no update is picked. So a refresh that only marks removed items cannot be confirmed from that panel yet; `confirmSourceImport` itself now accepts it. Wiring that is CH-Z3 / the owner of that panel (not mine: card says no other App change). Coordinator may want CH-Z3 to know.
- From the CH-Z2 reviewer: an item with a `key` but no `id` would be listed as removed on a full refresh. `applyZoteroOutcome` applies exactly the ids it is given, so that case is a Z2 matter; nothing here guards it. The sources are only flagged (never deleted) and the flag clears on the next refresh that lists them.

## Mac-only check
- On the Mac app with Zotero running, never against a real Zotero here: refresh everything, apply; a source Zotero no longer lists is tagged "No longer in Zotero" (the tag is drawn by another card), a footnote citing it still prints, and Cancel in the review leaves the version unchanged.

## Document lines
- `docs/limitations.md`: "Applying a Zotero refresh (library version stored, removed items flagged, returned items unflagged) was only tested with unit tests and the browser preview, never a real Zotero."

## E2E result
`E2E(tests/zotero.spec.ts tests/research.spec.ts tests/my-research.spec.ts)` via slot 1: `34 passed (2.1m)`, none skipped, slot released status=0 (log: `node_modules/.cache/personal-word-beta/v6/CH-Z4-logs/e2e.log`). The browser preview never runs the native Zotero path, so this shows the research panel still works, not the refresh itself.
