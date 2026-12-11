# CB-4 (T651) -- PDF export accepts a tab character

## What changed
- `src/export/pdf/fonts.ts` `segment`: the text is turned from `\t` to four spaces before the character loop. The throw was in `selectShard` called from `segment` (step 1 stack), so `text.ts` was not touched.
- `src/export/pdf/codeBlock.test.ts`: two new cases (code line starting with a tab is drawn further right than the line above; paragraph "first<TAB>second" exports, both words are drawn, and the PDF has the same page count as "first second" with a space, which is 1).

## Fail-first (untouched tree)
```
Error: PDF export currently supports Latin, Greek, and Cyrillic text. ...
 > shapeError src/export/pdf/fonts.ts:95:5
 > selectShard src/export/pdf/fonts.ts:109:11
 > segment src/export/pdf/fonts.ts:136:21
```
Both new cases failed with this; both pass after the change.

## Checks
- `npm test -- src/export/pdf/codeBlock.test.ts src/export/pdf-fonts.test.ts src/export/pdf/notes.test.ts`: 3 files, 15 tests pass.
- tsc -b: no error from this card (unrelated `src/research/apa/fixtures.ts` unused `i`).
- Snapshots: no change from this card (`git status --short src/export/__snapshots__` shows only defaults.test.ts.snap, modified by someone else before this card).
- Chicago snapshot test: the same 6 cases fail as at batch start; none is new.

## Chicago output lines
None. Fixture texts contain no tab, so no output changes (only text with a tab, which used to throw, now draws).
## Mac-only check
None.
## Document lines
docs/limitations.md: none (a tab in PDF text now draws as four spaces).

## Repair (b6-repair, Opus, 2026-12-11)
Rejected once by b6-rev-d: card step 3's "page count is unchanged" was not checked (the case checked only a non-empty file).
- `src/export/pdf/codeBlock.test.ts`, case "draws both words of a paragraph with a tab between them, on the same page": it now exports the same one-paragraph project twice, with "first second" (a space) and with "first<TAB>second", loads each PDF with pdf-lib's `PDFDocument.load(new Uint8Array(await blob.arrayBuffer()))`, and expects equal `getPageCount()`, and 1. The two words-drawn checks stay. No other file changed.
- Fail-first: unchanged from above (on the untouched tree the tab export throws in `shapeError`, so this case fails before it reaches the page count).
- Checks: `npm test -- src/export/pdf/codeBlock.test.ts src/export/pdf-fonts.test.ts src/export/pdf/notes.test.ts`: 3 files, 15 tests pass, exit 0 (log `node_modules/.cache/personal-word-beta/v6/CB-4-logs/repair-unit.log`). `npx tsc -b`: exit 0, no output (`CB-4-logs/repair-tsc.log`).
