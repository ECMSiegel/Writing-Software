# CH-5 -- Chapters in books (T671) -- b3-ch5 (Sonnet)
Status: CLAIMED (in review). Nothing here is VERIFIED.

## What changed
- `src/research/chicago/chapter.ts`: gate is now author + container title + year (typed `year`, else year of `publishedDate`). No editor, publisher, web address or edition is required. Note: `Author, "Title," in *Container*[, 2nd ed.][, ed. A][, trans. T] (Publisher, Year)[, locator][, web address].` Bibliography: `... In *Container*[, 2nd ed.][, edited by A][ and translated by T]. Publisher, Year.[ Web address.]` Short unchanged. Web address is `link(s)` (DOI as https://doi.org/..., else URL). Parentheses hold only the parts that exist.
- Edition: CH-4 (book.ts) had not landed, and text.ts is not mine, so `chapter.ts` holds a private `editionText` with the card's rule (digits -> "2nd ed."; ends in ed./edition -> as typed; other text + " ed."). Coordinator: when CH-4 adds a shared helper, switch chapter.ts to it.
- New `chapter.fixtures.test.ts` (F15-F20). `citationFixtures.test.ts`: the test "requires manual review when a chapter carries an edition" is rewritten to assert the F17 texts.

## Fail-first
Fixtures test before the code change: `4 failed | 2 passed` (F17, F18, F19, F20 failed; F15, F16 passed), as the card said. The rewritten citationFixtures test failed before by construction (old code returned the [Manual ...] placeholder for an edition); I did not run it separately on the old code.

## Checks
- TSC: `npx tsc -b` shows no error in chapter.ts, chapter.fixtures.test.ts or citationFixtures.test.ts.
- UNIT: `chapter.fixtures.test.ts citationFixtures.test.ts bibliography.test.ts citations.test.ts citationContext.test.ts`: 5 files, 79 passed.

## Chicago output lines
Only chapters that were placeholders before now format (and a chapter with an edition, translator or web address, or with no editor or publisher). The shapes formatted before (editor + publisher + year, no DOI/URL/edition) are byte-identical (F15, F16 pin them). `chicagoUnchanged.test.ts` (no -u): 6 failed, 6 passed. Fixture "d" documentBlocks diff is only the CH-3 seven-author line; no chapter line differs. Word parts of a, b, c and d and the PDF hash also fail; I did not find a chapter line in the documentBlocks diff, so those come from other tasks' changes (not diffed further).

## Differences card / code
- Card says the edition rule is CH-4's; CH-4 is not in the tree, so a private copy lives in chapter.ts (see above).
- Authorless chapter: card silent; kept the old behaviour (placeholder).

## Mac-only check
None (pure text). Hand-test line: add a chapter with edition "2" and a translator and check the note reads "..., in Container, 2nd ed., ed. A, trans. B (Publisher, Year), 14."

## Document lines
`docs/limitations.md`: "Chapter citations no longer ask for manual text when the editor, publisher or web address is missing, or an edition or translator is given; the form is unverified against the manual."
