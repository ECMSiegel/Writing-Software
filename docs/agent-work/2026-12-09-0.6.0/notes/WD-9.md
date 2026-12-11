# WD-9 -- The contents shows page numbers when Word opens the file (T740) -- CLAIMED

## Step 1: what the library does (scratch copy, `bookFixture()`, nothing in the shared tree edited)
- (a) `layoutDocument(document).stoppedAt` is `undefined` for `bookFixture()` (Times New Roman, no hyphenation): the layout finishes.
- (b) Without `pageNumbers` the TOC field's begin is `<w:fldChar w:fldCharType="begin" w:dirty="true"/>`. With `pageNumbers: estimatePageNumbers` the `dirty` is gone (clean field, Word does not ask).
- (c) Card says / code says (Decision 9): the card expects the cached entries to hold digits once `pageNumbers` is given. They do not: `bookFixture()` with `pageNumbers` and the same `cachedEntries` gives clean entries that are all blank (`<w:t xml:space="default"></w:t>`), because a cached entry has no `href` bookmark to ask the layout about (`ToCEntry = { title, level, page?, href? }`). Written with no `cachedEntries`, the library writes the entries itself from the Heading 1 to 2 paragraphs, each a link to a bookmark `_TocN` on the heading plus a `PAGEREF` field, and the layout fills them ("i", "iii", "1", "1", "1", "2", "3" for the fixture). The footer's `PAGEREF pw_last` also gets its result ("3"). `settings.xml` has no `<w:updateFields` either way.
- So the numbered file is built with the library's own entries (same seven entries, same order: front matter, After the page break, Body, Synthetic body, A second-level heading, Bibliography, Notes). Told to the coordinator by message.
- Speed (the layout is synchronous): 5,000 words about 5 s, 10,000 about 11 s, 20,000 about 10 s, 40,000 about 24 s, 100,000 about 233 s (one run, the Mac partly busy). The 100,000-word case is far over the card's 20 seconds, so the cutoff rule of step 5 applies: the layout runs only when the project has fewer than 20,000 words (words of `d.blocks` runs, table cells included, notes not counted).

## What changed
- `src/export/docx/index.ts`:
  - `contentsField(numbered)`: `numbered` writes the contents without `cachedEntries` (library-made entries with bookmarks); otherwise the cached entries exactly as before. `bodyChildren`, `wordSections` and `buildDoc` take the flag; `wordSections` is now a function so each Document gets fresh paragraph objects. `buildDoc(fonts, numbered, pageNumbers?)`.
  - `numberedContents(fonts)`: only when `s.toc` and fewer than `LAYOUT_WORD_LIMIT` (20,000) words. Loads `docx/layout` with a dynamic `import()` (its own chunk, 1.04 MB / 347 KB gzip, only when the contents is on and the project is short). `layoutDocument(buildDoc(fonts, true)).stoppedAt` must be `undefined`; then packs `buildDoc(fonts, true, estimatePageNumbers)` and `everyEntryHasNumber(blob)` (new function at the top of the file, JSZip imported dynamically) must find at least one entry and a non-empty `PAGEREF _Toc` result for every entry. Anything else, or any error inside, gives `undefined` and the old file is packed (dirty field, no numbers).
  - The existing retry without fonts is kept for both paths (`numberedContents([])` then the plain build).
- `src/export/docxContentsNumbers.test.ts` (new, 7 tests): layout finishes -> titles, every entry numbered, clean field, no `updateFields`; stop (a document font not in the width tables, "Garamond") -> exactly today's file; finishes but one entry blank (mock of `estimatePageNumbers` that drops the last `_Toc` bookmark) -> today's file; contents off -> `layoutDocument` and `estimatePageNumbers` never called; 5,000 words get numbers; 100,000 words export in under 20 s and keep today's file; 20,000 words or more never run the layout. (The card named hyphenation as the stop: it does not stop `bookFixture()`, so a font was used.)
- `src/export/toc.test.ts` (registered with `files add`, Decision 7): the helper `cached` read only `xml:space="default"` text, which exists only in the cached form; it now reads the first text of each paragraph of the contents field, so it works for both forms. Timeouts 30 s on the contents tests (first load of the layout code takes seconds when the Mac is busy).
- `src/export/docxPackage.test.ts` (WD-5's file, registered with `files add`): two tests got a 30 s timeout; it timed out at 5 s in a full parallel `npm test -- src/export` because `bookFixture()` now also runs the layout. Alone it passes. Nothing else changed in it.
- `src/export/__snapshots__/defaults.test.ts.snap`: NOT changed by this card (its fixture has no contents). `git status` shows it modified only from WD-7. No `-u` run.
- Stored hashes in `multiparagraphNote.test.ts` and `document.test.ts`: both pass unchanged (their fixtures have no contents).

## Fail-first (untouched `docx/index.ts`)
```
FAIL a layout that finishes gives the contents its numbers and a clean field
AssertionError: Synthetic front matter: expected '' to match /^(\d+|[ivxlcm]+)$/
FAIL a layout that stops gives today's file ...      AssertionError: expected 0 to be greater than 0   (layout never called)
FAIL a layout that finishes but leaves one entry blank ...   AssertionError: expected 0 to be greater than 0
FAIL a 100,000-word project ... (entry count; the timing 0.6 s)
Tests 4 failed | 1 passed (5)      (log: node_modules/.cache/personal-word-beta/v6/WD-9-logs/failfirst.log)
```
(The "contents off" case passes before and after, as it should.) For `toc.test.ts` the old helper read against the new file gave `expected [] to deeply equal [ 'Synthetic front matter', ... ]` (three cases).

## Checks
- `npx tsc -b`: exit 0 (`WD-9-logs/tsc2.log`).
- `npm test -- src/export/docxContentsNumbers.test.ts src/export/toc.test.ts` : 14 passed.
- ALL of `npm test -- src/export` (`WD-9-logs/export3.log`): 39 files, 385 passed, 6 failed, all six are `chicagoUnchanged.test.ts` (Word parts a, b, c, d; d documentBlocks; d PDF hash), the same six as at the start of the batch (Decision 20). The acceptance files docxContentsNumbers, toc, pageNumbers, docx-fonts, defaults pass.
- E2E `tests/fp-export-popover.spec.ts tests/features.spec.ts` through slot (`WD-9-logs/e2e.log`): 27 passed. The vite build bundles `docx/layout` as `dist/assets/layout-*.js` (1,043 kB, gzip 347 kB), the browser build works.
- 100,000 words: with the cutoff the export takes under 20 s (the test records the time); 20,000 words about 10 s with the layout.
- Warning for the gate: every export with the contents on and under 20,000 words now runs the layout (about 0.5 s per 1,000 words, and a few seconds to load the layout code the first time). Under heavy load other tests that export a book with the contents on could meet the 5 s default timeout (docxStyles.test.ts, pageFooterExport.test.ts, docxPageBreak.test.ts did not fail in my runs; I did not touch them).

## Chicago output lines
With the contents on and the layout finishing (fixtures b and c of `chicagoUnchanged`; fixtures a, d have no contents), in `word/document.xml`, before -> after:
- Field begin: `<w:fldChar w:fldCharType="begin" w:dirty="true"/>` -> `<w:fldChar w:fldCharType="begin"/>`.
- Each entry paragraph, e.g. before `<w:p><w:pPr><w:pStyle w:val="TOC1"/><w:tabs><w:tab w:val="clear" w:pos="9026"/><w:tab w:val="right" w:pos="9025" w:leader="dot"/></w:tabs></w:pPr><w:r><w:t xml:space="default">Synthetic body</w:t><w:tab/><w:t xml:space="default"></w:t></w:r></w:p>`; after `<w:p><w:pPr><w:pStyle w:val="TOC1"/><w:tabs><w:tab w:val="right" w:pos="9360" w:leader="dot"/></w:tabs></w:pPr><w:hyperlink w:history="1" w:anchor="_Toc13"><w:r><w:t xml:space="preserve">Synthetic body</w:t></w:r><w:r><w:tab/></w:r><w:r><w:fldChar w:fldCharType="begin"/><w:instrText xml:space="preserve">PAGEREF _Toc13 \h</w:instrText><w:fldChar w:fldCharType="separate"/><w:t xml:space="preserve">1</w:t><w:fldChar w:fldCharType="end"/></w:r></w:hyperlink></w:p>`. The right tab stop is 9360 (the text width) with no "clear" stop; the last paragraph gains a separate `<w:p><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>` holding the field end.
- Each Heading 1 and 2 paragraph (including "Bibliography" and "Notes") gains `<w:bookmarkStart w:name="_TocN" w:id="N"/>` before its first run and `<w:bookmarkEnd w:id="N"/>` after the last.
- `pw_last` bookmark id changes (1 -> 9, the library numbers bookmarks in order).
- `word/footer*.xml` (when "page X of Y" uses PAGEREF): `<w:fldChar w:fldCharType="begin" w:dirty="true"/>...<w:fldChar w:fldCharType="separate"/><w:fldChar w:fldCharType="end"/>` -> `<w:fldChar w:fldCharType="begin"/>...<w:fldChar w:fldCharType="separate"/><w:t xml:space="preserve">3</w:t><w:fldChar w:fldCharType="end"/>` (the layout's page number as the result).
- Not changed: `styles.xml`, `settings.xml`, `footnotes.xml`, `endnotes.xml`. The title and creator dates differ per run only.
- With a font the layout cannot measure, a hyphenating word it cannot split, a project of 20,000 words or more, or any entry left blank: the file is exactly as before this card.

## Mac-only check
Open `test-results/export-fixtures/word/book.docx` (contents on, Times New Roman) in Word for Mac: (1) no "update fields?" question on opening; (2) the contents shows numbers; compare each with the heading's real page (front pages in roman: "i", "iii" -- these are the layout's estimate, not Word's own numbers); (3) the footer's "page X of Y" shows a Y; (4) Update Field on the contents keeps the document font and the level-2 indent. Then export a project with a font that is not Times New Roman, Arial or Calibri (for example Garamond): Word asks to update the fields as before and fills the numbers itself.

## Document lines
`docs/limitations.md`: "The Word contents shows page numbers when you open the file, for a project under 20,000 words in a standard font (Times New Roman, Arial, Calibri and the like); the numbers are the app's own estimate of Word's page breaks and can differ by a page in odd layouts. For a longer project, a font Word's width tables do not know, or a layout the estimate cannot follow, Word asks to update the fields and fills the numbers in itself."
