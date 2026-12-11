# WD-1 -- Test Word files, one per class of gap (T636) -- CLAIMED

## What changed
- New `src/export/wordParts.ts`: `wordParts(blob)` returns the seven XML parts (document, styles, settings, numbering, footnotes, endnotes, core) as strings, `""` when absent.
- New `src/export/wordFixtures.ts`: `codeFixture`, `bookFixture`, `notesFixture`, `tableFixture`, `linksFixture`, and `wordFixtures` (keys code, book, notes, table, links). All text is synthetic.
- New `src/export/wordFixtures.test.ts` (7 tests).
- `scripts/render-export-fixtures.mjs`: also writes `test-results/export-fixtures/word/<name>.docx` (folder created; nothing under docs/).
- Setting names found as the card needed: `documentSettings.frontMatterEnd` (id of the first body section), `notes: "end"|"foot"`, `toc`, `pageNumberStyle: "n-of-total"`. So front matter IS in `bookFixture` (a second section "Body"; front matter ends there). No default taken.
- bookFixture uses `templateId = "chicago"` (a literal assignment in fixture data, not a comparison).

## Fail-first (before wordParts.ts / wordFixtures.ts existed)
```
FAIL  src/export/wordFixtures.test.ts [ src/export/wordFixtures.test.ts ]
Error: Cannot find module './wordFixtures' imported from .../src/export/wordFixtures.test.ts
Test Files  1 failed (1)
```

## Checks
- UNIT(src/export/wordFixtures.test.ts): 1 file, 7 tests passed.
- TSC: see the line at the bottom.
- `node scripts/render-export-fixtures.mjs` wrote 5 files in `test-results/export-fixtures/word/`: book.docx 12064 B, code.docx 10633 B, links.docx 11545 B, notes.docx 10651 B, table.docx 10819 B (`ls ... | wc -l` prints 5).
- `git status --short docs/`: only this notes file is new from this task.

## Chicago output lines
None: no export code changed.

## Mac-only check
Open each of the five .docx in Microsoft Word on the Mac: each opens with no repair prompt. Fixture-specific lines for later cards: code.docx shows five lines in the code block (WD-2); book.docx shows contents, endnotes at the end, "page X of Y".

## Document lines
None.
- TSC: first run showed errors only in `src/research/sourceMerge.test.ts` (Source fields `section`, `genre`: another card's work, not my paths); re-run later: `npx tsc -b` no errors.
