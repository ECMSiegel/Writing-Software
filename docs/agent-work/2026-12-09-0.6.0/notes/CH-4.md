# CH-4 -- Books: edition, translator, "n.d." (T670) -- b4-ch4 (Sonnet)
Status: CLAIMED (in review). Nothing here is VERIFIED.

## What changed
- `src/research/chicago/book.ts`: book note and bibliography now print edition, translator and "n.d.". New exported helper `editionText(edition)` (digits -> "2nd ed."; text ending "ed."/"edition" as typed; other text + " ed.").
- New `src/research/chicago/book.fixtures.test.ts` (F01, F05-F14 plus `editionText` cases).
- SHARED HELPER FOR A LATER CARD: `editionText` exported from `src/research/chicago/book.ts`. `chapter.ts` (CH-5, not held by CH-4) still has its private `editionText` copy; a later card should import this one instead.

## Fail-first
The code was edited before the first run, so the fixture failure on the old code was not captured directly (a scratch copy cannot work: `citationParts` always loads the real `book.ts`). Observed: before the helper existed, the test run showed `13 failed | 11 passed` (all editionText cases failed: "editionText is not defined"; the 11 fixture cases ran against the new code). A scratch run with the old `book.ts` and a stub helper failed 11 editionText cases only, for the reason above. The card states F05, F06, F07, F14 fail on the old code; I did not reproduce that myself. The old-code output for those four fixtures is in "Chicago output lines" below, derived by reading the old code.

## Checks
- TSC: `npx tsc -b`, no error in book.ts or book.fixtures.test.ts (filtered output empty).
- UNIT: `book.fixtures.test.ts citations.test.ts bibliography.test.ts noteForms.test.ts`: 4 files, 77 passed.
- No existing test pinned "(Publisher)" without "n.d.".

## Chicago output lines
- F05 (edition "2"): note before `Ana Reyes, *Salt Gardens* (Tern Press, 2019), 44.` after `Ana Reyes, *Salt Gardens*, 2nd ed. (Tern Press, 2019), 44.`; bibliography before `...*Salt Gardens*. Tern Press, 2019.` after `...*Salt Gardens*. 2nd ed. Tern Press, 2019.`
- F06 (editor + translator): note adds `, trans. Kim Ross` after `, ed. Ola Dube`; bibliography adds ` Translated by Kim Ross.` after `Edited by Ola Dube.`
- F07 (translator only): note adds `, trans. Kim Ross`; bibliography adds `Translated by Kim Ross.`
- F14 (publisher, no year): note `(Tern Press)` -> `(Tern Press, n.d.)`; bibliography `Tern Press` -> `Tern Press, n.d.`
- Any stored book with an edition or translator now prints them; short note unchanged.

## Differences card / code
None.

## Mac-only check
None (pure text). Hand test: book with edition "2" and a translator; the note reads "Title, 2nd ed., trans. B (Publisher, Year), 44."

## Document lines
`docs/limitations.md`: "Book edition, translator and 'n.d.' follow the fixture text, unverified against the manual."
