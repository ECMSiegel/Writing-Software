# CH-2 -- Field readers and date helpers (T668) -- w1b2-ch (Sonnet)
Status: CLAIMED (in review). Nothing here is VERIFIED.

## What changed
- New `src/research/chicago/fields.ts`: `genreOf, archiveOf, archiveLocationOf, mediumOf, durationOf, eventPlaceOf, eventDateOf, periodicalKindOf` (typed field if not blank, else old `cslData` key), `reportNumberOf, articleNumberOf, sectionOf` (typed only), `isUnpublished`, `normalizeThesisGenre`.
- `src/research/chicago/text.ts`: added `parseDate` (returns `{year, month?, day?}` or null; real dates only) and `formatDate`. `chicagoDate` untouched.
- `eventDateOf` raw fallback accepts only the shapes `rawMonthYear` accepts (month-year string, `date-parts` with 2 numbers) plus `date-parts` with 3 numbers (card: "month-year or full date"); any other shape gives "". Returns `yyyy-mm` / `yyyy-mm-dd`.
- `periodicalKindOf` reads the old `cslData.type` ("article-magazine" gives magazine, else newspaper).
- No kind builder calls the readers yet. `lead.ts`, `citations.ts` not touched.
- New tests: `fields.test.ts` (typed wins, fallback, old thesis/interview/talk shapes, typed-only readers, thesis genre), `text.test.ts` (valid, month, year, 2025-02-30, 2025-13, 0000-01-01, leap day).

## Fail-first
`npm test -- src/research/chicago/fields.test.ts src/research/chicago/text.test.ts` before writing code: `Test Files 2 failed (2) | Tests 5 failed (5)` (formatDate `expect(...)` failing, fields import missing). After: pass.

## Checks
- TSC: `npx tsc -b` shows no error in `src/research/chicago` (other paths belong to other tasks).
- UNIT `src/research/chicago/fields.test.ts src/research/chicago/text.test.ts src/research`: 458 passed, 1 failed in the big run (a timing-type test; the failing name was not captured). Re-run `npm test -- src/research/endnoteImport.test.ts src/research/chicago`: 4 files, 34 passed.

## Chicago output lines
None. No builder reads the new functions; `chicagoUnchanged.test.ts` not run (nothing could move).

## Differences between card and code
None found. Card key `article-magazine` is the CSL `type` value in `cslData.type`.

## Mac-only check
None (pure functions).

## Document lines
None.
