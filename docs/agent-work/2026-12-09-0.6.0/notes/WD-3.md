# WD-3 -- Second and later paragraphs of a note are indented in Word (T734) -- CLAIMED

## What changed
- `src/export/docx/notes.ts`: in `footnotesFor` and `endnotesFor`, paragraph index 0 is unchanged; index above 0 gets `indent: { firstLine: 240 }` (constant `LATER_PARAGRAPH_INDENT`).
- Measure: the PDF indents continuation paragraphs 12 pt past the first line (`src/export/multiparagraphNote.test.ts`: `lines[1].x - lines[0].x` is 12, from `src/export/pdf/notes.ts`), a fixed number, so 12 x 20 = 240 twips, not the 360 default. The card's "stop if the PDF's indent is not a fixed measure" does not apply.
- `src/export/multiparagraphNote.test.ts`: three new cases (footnotes, endnotes, one-paragraph note has no `<w:ind`). Uses `notesFixture`, `wordParts` (WD-1). No existing case needed rewriting.

## Fail-first (tree untouched)
```
FAIL ... DOCX indents the second and later note paragraphs by 240 twips ... (footnotes)
AssertionError: expected '<w:p><w:pPr><w:spacing w:line="240"/>...' to contain '<w:ind w:firstLine="240"'
FAIL ... same way (endnotes)  (same assertion)
Tests  2 failed | 8 passed (10)
```
(The one-paragraph case passed before and after, as it should.)

## Checks
- UNIT(multiparagraphNote, notes, notesOrder, defaults) plus chicagoUnchanged: 5 files, 28 tests passed. `git status --short src/export/__snapshots__` empty (defaults snapshot unchanged).
- TSC: 4 errors, all in files held by other tasks (`src/export/typst/data.test.ts`, `src/research/pdf/quoteMatch.test.ts`); none in my paths. Earlier run in this card was 0 before they landed.

## Chicago output lines
`chicagoUnchanged.test.ts` run once, no -u: passed (snapshot file unchanged). Reason: its fixtures have only one-paragraph notes. For a Chicago project with a multi-paragraph note, `word/footnotes.xml` / `word/endnotes.xml`: second and later paragraphs of that note go from `<w:pPr><w:spacing w:line="240"/></w:pPr>` to `<w:pPr><w:spacing w:line="240"/><w:ind w:firstLine="240"/></w:pPr>`. Nothing else changes.

## Mac-only check
Open `test-results/export-fixtures/word/notes.docx` in Word: the note's second paragraph starts indented about a sixth of an inch (12 pt) more than the first line's left edge; the first paragraph is unchanged. Then switch the project to endnotes and look at the end of the document.

## Document lines
None.
