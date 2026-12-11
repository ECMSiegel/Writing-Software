# WD-4 -- Lists inside table cells keep their bullets in Word (T735) -- CLAIMED, in review

## What changed
- New `src/export/docx/numbering.ts`: `numberingConfig(blocks)`. Same output as the old inline code for top-level lists (same reference `personal-word-<kind>-<id>`, nine levels, same indents); now it also walks `b.table.rows[].cells[].blocks` recursively. One definition per `list.id`, first seen wins (the card's default).
- `src/export/docx/index.ts`: the inline `numbering.config` block is replaced by `numbering: { config: numberingConfig(d.blocks) }`; import added; the now unused `LevelFormat` import removed.
- New `src/export/docxLists.test.ts` (uses `tableFixture()` and `wordParts`).
- Gathered notes are not touched, as the card says.

## Fail-first (untouched tree)
`npx vitest run src/export/docxLists.test.ts`: `AssertionError: expected 0 to be greater than 0` at `used.length`. The table-cell list paragraph had no `w:numId` at all in `document.xml` (the library drops the numbering link when the reference is not defined). After the change the test passes.

## Check output
- `npx tsc -b`: no errors.
- `npx vitest run src/export/docxLists.test.ts src/export/defaults.test.ts src/export/document.test.ts`: 3 files, 47 tests passed (log `node_modules/.cache/personal-word-beta/v6/WD-4-logs/unit.log`). The defaults snapshot is unchanged.

## Chicago output lines
- Nothing changes for a Chicago project with no list inside a table cell. Where a Chicago project does hold one: `word/numbering.xml` gains one abstractNum and num for it, and the cell paragraph in `word/document.xml` gains `<w:numPr>` (before: no `w:numPr`, so no bullet in Word). None of the four snapshot fixtures has such a list.
- `npx vitest run src/export/chicagoUnchanged.test.ts` (no -u; log `.../WD-4-logs/chicago.log`): 9 passed, 3 failed, all on fixture d (every source kind): documentBlocks, Word parts (`word/document.xml`), PDF hash. The only text difference is expected `"One, Ann, Ben Two, and Cy Three, et al. "` vs received `"One, Ann, Ben Two, Cy Three, et al. "` (source "Seven Authors"). NOT MINE: a names change from another card (looks like CH-3, more than six authors); the PDF hash differs for the same reason (inferred). Nothing in the diff touches numbering.

## Mac-only check
Export a project with a bulleted list inside a table cell and open it in Word for Mac: the items show bullets.

## Document lines
`docs/limitations.md`: remove any line saying lists inside table cells lose their bullets in Word, if present.

## Repair (w1b2-fix, after rejection by w1b2-rev2)
Rejection: GUARDS failed because `src/productName.test.ts` still expected the never-change list-numbering name `` `personal-word-${list.kind}-${list.id}` `` in `src/export/docx/index.ts`; WD-4 moved it to `src/export/docx/numbering.ts`. Decision 7: this task owns the test it broke.

Change: registered `src/productName.test.ts` on T735 and changed only that one NEVER_CHANGE entry's file from `src/export/docx/index.ts` to `src/export/docx/numbering.ts`. The name itself is unchanged; nothing else in the file changed.

GUARDS before the repair (`npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`):
```
 × `personal-word-${list.kind}-${list.id}` is still in src/export/docx/index.ts
 Test Files  1 failed | 2 passed (3)
      Tests  1 failed | 32 passed (33)
```
GUARDS after the repair:
```
 Test Files  3 passed (3)
      Tests  33 passed (33)
```
Card unit test re-run (`npm test -- src/export/docxLists.test.ts`): 1 passed (1). No product code touched by the repair.
