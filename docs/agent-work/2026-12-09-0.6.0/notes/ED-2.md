# ED-2 notes (T610, wk-ED-2) -- CLAIMED, not VERIFIED

## What changed
- New `src/organization/findCore.ts`: `LEAF`, `FindOptions`, `findTextRanges` (regex "giu"/"gu", non-overlapping, never empty; whole word uses the bar's rule: an edge is accepted when the neighbour is not a word character OR the match's own edge character is not one). New `findCore.test.ts` (6 cases).
- `src/editor/find.ts`: `findMatches` calls `findTextRanges`; local `LEAF`/`WORD` and the length-guard deleted.
- `src/organization/replaceAll.ts`: local `LEAF`/`WORD`/`FindOptions` removed; imports from `./findCore`, re-exports `FindOptions`, `findRanges = findTextRanges`. No importer outside `src/organization` changed (only `replaceAll.test.ts` imports `findRanges`).
- Tests added: `find.test.ts` (dotted I; "-foo" whole word), `replaceAll.test.ts` (dotted I with a second match in the same text block; "-foo").

## Fail-first (untouched tree, `npm test -- src/editor/find.test.ts src/organization/replaceAll.test.ts`)
3 failed, 34 passed: find.test dotted-I (matches length 0, expected 1); replaceAll dotted-I (count 0, expected 2); replaceAll "-foo" (count 0, expected 1). The find.test "-foo" case passed on the untouched tree because the bar already used that rule (only project Replace was different), as the card says.

## Checks
- `npm test -- src/organization src/editor/find.test.ts`: 9 files, 117 tests pass.
- TSC: no error in my files. `npx tsc -b` reports errors in `src/editor/pageSpacers.ts` (another task's file, `Boundary` type); not mine.
- GUARDS (nativeControls, testEvidence, productName): 33 pass.
- E2E `tests/my-find.spec.ts tests/my-find-project.spec.ts tests/my-undo.spec.ts` (log `node_modules/.cache/personal-word-beta/v6/ED-3-logs/run2.log`): every existing spec in those three passes, none skipped; the one failure is the new ED-3 test (see ED-3 notes), not an existing spec.
- No existing test pinned the old whole-word rule; no "stop and ask" condition met.

## Card vs code
- The leaf marker in the bar changes from "\n" to the shared "￼" (card step 3 says import from findCore). A document that really contains "￼" in text is the only visible difference.

## Mac-only check
- In the Mac app: a section with "İstanbul and Istanbul": Find "istanbul" shows 1 match; project Find and Replace "istanbul" -> "Rome" replaces it.

## Limitations lines
- A typed "i" does not match "İ" (dotted capital I) with case ignored (simple case folding); the plain-I words in the same paragraph are found and replaced.

## Document lines
None beyond the Limitations line above.
