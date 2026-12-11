# WD-7 -- The Bibliography and Notes lines appear in the contents (T738) -- CLAIMED

## What changed
- `src/export/docx/index.ts`: new local `contentsHeading(text)`: a Heading 1 paragraph, `pageBreakBefore`, centred, spacing before/after 0, one run with `bold: false`. The Bibliography heading and the native-endnotes "Notes" heading use it. The contents' cached entries gain "Bibliography" (when `d.bibliography.length`) and "Notes" (when `s.notes === "end"` and notes are not gathered) after the body headings, in the order the headings are written (body, Bibliography, Notes). With gathered notes the existing "Notes" heading block is already a level-1 entry of the body list, so the order is body, Notes (and its section titles), Bibliography. Group headings inside the bibliography are untouched. `src/export/document/toc.ts` not changed.
- `src/export/toc.test.ts`: 3 new tests (native endnotes order and look; gathered order and one "Notes" only; no Bibliography entry when the setting is off). No existing test counted TOC entries, so none rewritten.
- `src/export/document.test.ts` (registered with `files add`, Decision 7): two stored hashes of the Chicago fixture's `word/document.xml` (`baseline.doc`, `UNTITLED_CHICAGO.docxDocument`) updated to the new values; they hash the same Bibliography paragraph that changed. The PDF hashes in those tests did not change.
- Snapshot `src/export/__snapshots__/defaults.test.ts.snap` updated with `-u` (only after seeing the diff below).

## Fail-first (untouched product code)
```
FAIL toc.test.ts > native endnotes: body, Bibliography, Notes   expected [ 'Synthetic front matter', ...(5) ] to deeply equal [...(6)]
FAIL toc.test.ts > gathered notes: body, Notes, Bibliography    expected [ 'Notes', 'Body' ] to deeply equal [ 'Notes', 'Bibliography' ]
Tests 2 failed | 5 passed (7)   (the "setting off" case passes before and after, as it should)
```
(The first draft of the expected lists lacked the section-title entry "Body"; corrected before the fix, not a product difference.)

## Snapshot diff (defaults.test.ts.snap, word-level; nothing removed)
Added on the Bibliography paragraph only: `<w:pStyle w:val="Heading1"/>`, `<w:spacing w:after="0" w:before="0"/>`, `<w:rPr><w:b w:val="false"/><w:bCs w:val="false"/></w:rPr>`. The fixture has no contents, so no cached-entry lines.

## Checks
- `npx tsc -b`: no errors.
- UNIT: toc, defaults, document, notesOrder, docxStyles, pageNumbers, pageFooterExport, productName: 8 files, 117 tests passed (`node_modules/.cache/personal-word-beta/v6/WD-7-logs/unit2.log`). Page-number tests unchanged (no section start or page count moved).
- Heading 1 look held: the built paragraph is `<w:pStyle Heading1/><w:pageBreakBefore/><w:spacing after=0 before=0/><w:jc center/>` with run `<w:b w:val="false"/>`; test asserts it.

## Chicago output lines
`chicagoUnchanged.test.ts` (no -u): Word parts of a, b, c still fail (WD-6's styles.xml lines; b and c also WD-6's TOCHeading) and d fails as before from CH-3. New from this card, in `word/document.xml` of every Chicago project with a bibliography:
- Before: `<w:p><w:pPr><w:pageBreakBefore/><w:jc w:val="center"/></w:pPr><w:r><w:t xml:space="preserve">Bibliography</w:t></w:r></w:p>`
- After: `<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:pageBreakBefore/><w:spacing w:after="0" w:before="0"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b w:val="false"/><w:bCs w:val="false"/></w:rPr><w:t xml:space="preserve">Bibliography</w:t></w:r></w:p>`
- Same change for the "Notes" paragraph when notes are native endnotes (fixture c).
- With contents on (b, c): the contents field gains cached entry "Bibliography" (and "Notes" in c) after the last body heading, level 1.

## Mac-only check
Open `test-results/export-fixtures/word/book.docx` in Word for Mac: the contents lists Bibliography and Notes; the two pages look as before (centred, not bold, no extra space above). Update Field keeps them in the contents.

## Document lines
None.
