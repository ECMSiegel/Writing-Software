# AP-7 notes (T666, worker b4-ap5) -- CLAIMED, not verified

## What changed
- `src/research/citationStyle.ts`: `listTitle` is "References" under APA; `noteParts(note, data, form?, locator?, apa?)` (Chicago path calls `footnoteParts` as before; APA: free-text note = its text, text+source note = text, space, `apa.inNote[id]`, or `(…)` while `apa` is undefined); new `inlineParts(id, apa?)` (`apa.inText[id]`, undefined for an id the engine has no entry for, `(…)` while `apa` is undefined); new `referenceItems(project, settings?, apa?)` (Chicago = `bibliographyItems`; APA = `orderReferences`).
- New `src/research/apa/references.ts`: `orderReferences`: "author" = engine order; "cited" = first-citation order, entries not cited (scope all) after in engine order; "type" = kind headings (same ids and text as Chicago's) then engine order inside each kind. `manualFull`/`manualShort` never read.
- Tests: `apa/references.test.ts` (15), `citationStyle.test.ts` (+6).

## Decisions where the card is silent
1. `referenceItems` is exported from `citationStyle.ts` (the seam), as the Interfaces list says; the test imports it from there.
2. APA with `apa` undefined: `referenceItems` returns `[]` (no placeholder entries).
3. `noteParts` under APA for a source mark with empty text (an in-text mark) returns `apa.inNote[id]`, else `apa.inText[id]`, else `[]`; `(…)` while `apa` is undefined.
4. `citationStyle.ts` now imports `bibliography.ts`, which imports `noteForms.ts`, which imports `citationStyle.ts` (a cycle, since AP-5). Everything used across it is a function called later, so tsc and all tests pass; flagged for the reviewer.

## Fail-first
Before the code: `Test Files 2 failed (2)`, `Tests 4 failed | 9 passed` plus `references.test.ts` could not load (`AP-7-logs/failfirst.log`): e.g. `citationStyle seam > APA: the list is References`, `inlineParts reads the formatted result...`. (The first run of the finished code failed 15 tests only because the test imported `referenceItems` from `./references`; fixed to import from the seam.)

## Check output
- `npx tsc -b`: exit 0, no output (`AP-7-logs/tsc2.log`).
- `npm test` on the card's UNIT list (`AP-7-logs/unit.log`): `Test Files 1 failed | 4 passed`, `Tests 6 failed | 80 passed`; the one failing file is `chicagoUnchanged.test.ts`.

## Chicago output lines (Decision 20)
None from this card: every Chicago case in `references.test.ts` and `citationStyle.test.ts` deep-equals the old functions. `chicagoUnchanged.test.ts` fails the same 6 cases as at the start of the batch (a/b/c Word parts, d documentBlocks, d Word parts, d PDF hash): not caused by this card. Nothing outside tests imports the new functions yet; `references.ts` is imported by `citationStyle.ts` statically but is tiny and pure (the engine, `citeproc`, is not touched), so a Chicago project does not load the APA engine.

## Screenshots
None.

## Mac-only check
None (pure functions).

## Document lines
- `docs/limitations.md` (APA): "While the first APA formatting is still running, in-text citations show (…) and the References list is empty."
