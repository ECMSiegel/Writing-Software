# WD-8 -- No blank line at the top of the page after a page break (T739) -- CLAIMED

## What changed
- `src/export/docx/runs.ts`: `createParagraph(s)(b, inCell, breakBefore?)`; `pageBreakBefore` is true for a `pageBreak` block or when `breakBefore` is set. `createBlockToDocx` untouched.
- `src/export/docx/index.ts`: `bodyChildren` now builds one list of the section's blocks plus the contents (title, field, trailing break; laid in at the same place as before, after the cut so `frontMatterBlockCount` is untouched). A break (a `pageBreak` block, or the contents' trailing break) followed by a paragraph, heading, code block, image or the Contents title is dropped, and that next item starts its page itself (`pageBreakBefore`). A break followed by a table, another break or nothing stays an empty break paragraph as today. The old `contents` array became `contentsTitle(breakBefore)` and `contentsField()`; same entries and options.
- `src/export/docxPageBreak.test.ts` (2 tests, `bookFixture`).
- `src/export/document.test.ts` (registered with `files add`, Decision 7): the stored hash `UNTITLED_CHICAGO.docxDocument` updated again (`fc5b5e3b...`): that Chicago project's title-page break is now folded. The PDF hashes in the test did not change.
- Snapshot `defaults.test.ts.snap`: NOT changed by this card (its fixture has no page break folded). `git status` shows it modified only from WD-7. No `-u` run here.
- Between the hand-written break and a section cut: in `bookFixture` the empty break that closes the front Word section (it holds the section's `sectPr`) is kept, as the card says (end of its Word section).

## Fail-first
With the fold switched off by hand (`startsAPage` forced false), the new test on the otherwise finished tree:
```
FAIL docxPageBreak.test.ts > no empty paragraph carries a page break, except the last of its Word section
AssertionError: expected [ ...(2) ] to deeply equal []
Tests 1 failed | 1 passed (2)
```
(two empty break paragraphs: the author's break, and the contents' trailing break.) Switch removed afterwards; both tests pass.

## Checks
- `npx tsc -b`: no errors.
- UNIT: docxPageBreak, toc, pageNumbers, pageFooterExport, defaults, document, docxStyles, docxRuns, media, notesOrder, blockQuote, tables: 12 files, 134 tests passed (`node_modules/.cache/personal-word-beta/v6/WD-8-logs/unit2.log`). No page number or section start test moved.

## Chicago output lines
In `word/document.xml` of a Chicago project (`bookFixture`, contents on), before -> after:
- The author's page break: before `<w:p><w:pPr><w:pageBreakBefore/><w:spacing .../>...</w:pPr></w:p>` (empty) then `<w:p>...Contents</w:p>`; after: no empty paragraph, the title is `<w:p><w:pPr><w:pStyle w:val="TOCHeading"/><w:pageBreakBefore/><w:jc w:val="center"/></w:pPr>...Contents...`.
- The contents' trailing break: before an empty `<w:p><w:r><w:br w:type="page"/></w:r></w:p>`; after gone, and the next paragraph (here the Heading 2 "After the page break") carries `<w:pageBreakBefore/>` in its `<w:pPr>`.
- The title-page break (a Chicago project without contents): the empty `pageBreakBefore` paragraph after the first section disappears and the first paragraph of the next section gains `<w:pageBreakBefore/>`, unless it ends a Word section or is followed by a table.
- Hashes: `document.test.ts` Chicago untitled case `docxDocument` 8f15...->b21f... (WD-7) ->fc5b... (this card).
- `chicagoUnchanged.test.ts` (no -u) still fails Word parts a, b, c (these lines plus WD-6/WD-7 lines) and d (CH-3 plus these).

## Mac-only check
Open `test-results/export-fixtures/word/book.docx` in Word for Mac with formatting marks on: no empty line at the top of the contents page nor of the page after the author's page break; "Contents" and the following heading sit on the first line of their pages. Check a title-page project: the second page starts with its first text, no blank line.

## Document lines
None.
