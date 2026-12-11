# WD-2 -- A code block shows as lines in Word; tabs and soft hyphens survive (T733) -- CLAIMED

## What changed
- `src/export/docx/runs.ts`: `run` now returns a list of runs. New helpers `pieces` and `textRuns`: text is split on line ends (`\r\n`, `\r`, `\n`), each line after the first starts with a break; tab becomes `Tab`, U+00AD `SoftHyphen`, U+2011 `NoBreakHyphen` (children of the run). Text with none of those characters goes through the same `text` option as before. The link branch uses the same helper. `createParagraph` uses `flatMap(run)`.
- `run(` has no other caller (`grep`): only `createParagraph` in runs.ts; `createParagraph` is also used by `src/export/docx/index.ts` and `src/editor/media.test.ts` (that test passes).
- New `src/export/docxRuns.test.ts` (2 tests, using `codeFixture`, `wordParts` from WD-1).
- A heading cannot contain `\n` in the editor schema (headings are inline-only text; hardBreak is a separate `lineBreak` run), so headings are unaffected. Inferred, not tested.

## Fail-first (tree untouched)
```
FAIL docxRuns.test.ts > a code block is written as lines ...  AssertionError: expected '<w:t xml:space="preserve">line one\n\...' not to contain '\n'
FAIL docxRuns.test.ts > soft hyphen and no-break hyphen ...    AssertionError: expected +0 to be 1   (<w:softHyphen/> count)
Tests  2 failed (2)
```

## Checks
- UNIT(docxRuns, defaults, multiparagraphNote, notes, paragraphLook, blockQuote) plus `src/editor/media.test.ts`: 7 files, 68 tests passed. The defaults snapshot did not change (`git status --short src/export/__snapshots__` empty).
- TSC: `npx tsc -b`, 0 errors.
- The plain string "\t" was not needed: `Tab` children are used.

## Chicago output lines
`npm test -- src/export/chicagoUnchanged.test.ts` run once (no -u): 12 passed, snapshot file unchanged. So no change to the four Chicago fixtures (none has a line end, tab, U+00AD or U+2011 in a run). A Chicago project that does: only those runs change, from one `<w:t>` holding the raw character(s) to separate `<w:br/>`, `<w:tab/>`, `<w:softHyphen/>`, `<w:noBreakHyphen/>` elements. Nothing else.

## Mac-only check
Open `test-results/export-fixtures/word/code.docx` (run `node scripts/render-export-fixtures.mjs`) in Word: the code block shows five lines (one empty), line two is tab-indented, line four has four leading spaces; the last paragraph shows a soft hyphen only at a line end and a hyphen that never breaks.

## Document lines
`docs/limitations.md`: remove any line saying a code block or a tab in Word collapses to one line. Note: a tab character in the app's text still shows as a space in the PDF (PDF exporter, unchanged).
