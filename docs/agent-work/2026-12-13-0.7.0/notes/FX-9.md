# FX-9 -- Word's footer counts the last page rightly
Task T830, worker w1-opus-b (Opus 5.5, high effort). Ledger row FX-d. State: CLAIMED, not VERIFIED (Word itself not opened).

## What changed
- `src/export/docx/page.ts`: `createPageLabels`' `numbering` argument takes an optional `ofTotal?: OfTotal` (`"section-pages" | "pages-minus-one"`, type exported). When set, "of Y" is written as `SECTIONPAGES` (`PageNumber.TOTAL_PAGES_IN_SECTION`) or as a dirty formula field holding a NUMPAGES field, `{ = { NUMPAGES } - 1 }`, built from two small helpers (`fieldChar`, a `BuilderElement` `w:fldChar`; `Instruction`, a `w:instrText` with `xml:space="preserve"`) inside one `TextRun` (the docx library accepts `XmlComponent` children). Unset: today's `NUMPAGES` / `PageReference(pw_last)` choice, unchanged.
- `src/export/docx/index.ts` (`exportDocx`): `ofTotal = lastPageInEndnotes ? (numbering.frontMatterEnd ? "section-pages" : "pages-minus-one") : undefined`, passed to the body footer's `createPageLabels`; no bookmark passed to `endnotesFor`. `totalPages`, the body bookmark for footnotes and no-note files, `needsLastPageBookmark`, and `numberedContents`' condition (`lastPageInEndnotes` still turns the numbered contents off) are unchanged. One comment above `needsLastPageBookmark` rewritten to say the endnote bookmark is gone.
- `src/export/docx/notes.ts`: `endnotesFor` loses its fourth parameter `lastPageBookmark` (its only caller no longer passes one) and the bookmark it wrote; the `Bookmark` import and the `noteIndex` argument it used go with it. The endnote paragraphs are otherwise as before.
- `src/export/docxLastPage.test.ts`: the WD-10 case "native endnotes: the bookmark sits once, in the last endnote..." and the dirty-field case "bookmark in an endnote, contents on: the footer's last-page result is left for Word..." rewritten (ledger FX-d supersedes WD-10's rule), as the card says. The two footnote / no-note cases and the "layout finishing" case are unchanged.
- `src/export/__snapshots__/chicagoUnchanged.test.ts.snap`: the one name-filtered update (diff below).
- `src/export/pageFooterExport.test.ts`: no change. Step 4: none of its cases combines endnotes with `PAGEREF pw_last` (its PAGEREF cases use footnotes or no notes), and all pass.

New / rewritten unit cases (`src/export/docxLastPage.test.ts`, 6 cases, was 5):
1. `FX-9 (a): roman front pages and endnotes: the footer's "of Y" is SECTIONPAGES, with no PAGEREF and no pw_last bookmark anywhere` (new)
2. `FX-9 (b): a Chicago title page, no front matter, endnotes: the footer's "of Y" is a dirty "= NUMPAGES - 1" field, with no PAGEREF and no pw_last bookmark anywhere` (new; `bookFixture()` with `frontMatterEnd` removed, project c's shape: Chicago, unnumbered title page, endnotes)
3. `endnotes, contents on: the contents is left for Word (dirty) and the footer asks Word for SECTIONPAGES, never a bookmark` (rewrites the dirty-field case)

## Fail-first (untouched tree, `npm test -- src/export/docxLastPage.test.ts`; log `node_modules/.cache/personal-word-beta/v7/FX-9-logs/failfirst.log`)
```
   × FX-9 (a): roman front pages and endnotes: the footer's "of Y" is SECTIONPAGES, with no PAGEREF and no pw_last bookmark anywhere 680ms
   × FX-9 (b): a Chicago title page, no front matter, endnotes: the footer's "of Y" is a dirty "= NUMPAGES - 1" field, with no PAGEREF and no pw_last bookmark anywhere 434ms
   × endnotes, contents on: the contents is left for Word (dirty) and the footer asks Word for SECTIONPAGES, never a bookmark 390ms
      Tests  3 failed | 3 passed (6)
```
(The first two failed on `expected ... not to contain 'PAGEREF'`: the footer held `<w:instrText xml:space="preserve">PAGEREF pw_last</w:instrText>`.)

## Snapshot diff (step 5; the only PINNED change, for every later card that runs PINNED this wave)
Command: `npx vitest run src/export/chicagoUnchanged.test.ts -t "c: as b with endnotes: Word parts" -u` -> `Snapshots 1 updated`, `Tests 1 passed | 11 skipped (12)`.
`git diff src/export/__snapshots__/chicagoUnchanged.test.ts.snap`: one hunk, `@@ -375,9 +375,9 @@ exports[`Chicago exports stay as recorded > c: as b with endnotes: Word parts 1`, two lines changed, `word/endnotes.xml` and `word/footer1.xml`; nothing else in the file. The full diff is saved at `node_modules/.cache/personal-word-beta/v7/FX-9-logs/snapshot.diff` (16 lines; each changed line is one long XML string). The changed text inside those two lines:
- `word/endnotes.xml`, removed: `<w:bookmarkStart w:name="pw_last" w:id="9"/><w:r><w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr><w:t xml:space="preserve"></w:t></w:r><w:bookmarkEnd w:id="9"/>`
- `word/footer1.xml`, before: `<w:fldChar w:fldCharType="begin" w:dirty="true"/><w:instrText xml:space="preserve">PAGEREF pw_last</w:instrText><w:fldChar w:fldCharType="separate"/><w:fldChar w:fldCharType="end"/>`
  after: `<w:fldChar w:fldCharType="begin" w:dirty="true"/><w:instrText xml:space="preserve">= </w:instrText><w:fldChar w:fldCharType="begin"/><w:instrText xml:space="preserve">NUMPAGES</w:instrText><w:fldChar w:fldCharType="separate"/><w:fldChar w:fldCharType="end"/><w:instrText xml:space="preserve"> - 1</w:instrText><w:fldChar w:fldCharType="separate"/><w:fldChar w:fldCharType="end"/>`
Entries a, b and d and every PDF hash: unchanged (the test passes with only this entry updated). Nothing under `src/export/pdf/` imports the Word code (card's Context).

## book.docx footer (step 6, for hand-test line 8)
`node scripts/render-export-fixtures.mjs` -> `test-results/export-fixtures/word/book.docx`. `word/footer1.xml` (roman front pages): `PAGE` only. `word/footer2.xml` (the body):
```
<w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:t xml:space="preserve">page </w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/><w:instrText xml:space="preserve">PAGE</w:instrText><w:fldChar w:fldCharType="separate"/><w:fldChar w:fldCharType="end"/></w:r><w:r><w:t xml:space="preserve"> of </w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/><w:instrText xml:space="preserve">SECTIONPAGES</w:instrText><w:fldChar w:fldCharType="separate"/><w:fldChar w:fldCharType="end"/></w:r></w:p>
```

## Stop conditions checked
- The docx library writes the nested formula field: yes (as above).
- Any other snapshot entry or PDF hash changes: no.
- A body section other than the last holds the endnotes: no. `lastPageInEndnotes` needs `noteNumbering !== "per-section"`, so the document is one section, cut at most into "front" and "body-start" (`roled` in `exportDocx`); the endnotes sit at the end of the document, in that last section.
- Limits, for the notes and the documents: "pages-minus-one" assumes the title page is the one page before page 1 (Chicago's `start: 0`); "section-pages" counts the whole body section, endnotes included. Both fields are worked out by Word; the "= NUMPAGES - 1" field is dirty, so Word asks to update fields when it opens the file (as it already does for the contents). SECTIONPAGES is written clean, like PAGE and NUMPAGES.

## Checks (Decision 18; commands printed by `plancheck.py --checks FX-9`)
1. TSC `npx tsc -b`: exit 0, no output.
2. PINNED `npm test -- src/export/chicagoUnchanged.test.ts`:
```
 Test Files  1 passed (1)
      Tests  12 passed (12)
```
3. PINNED `git status --short src/export/__snapshots__`:
```
 M src/export/__snapshots__/chicagoUnchanged.test.ts.snap
```
   (only that file; its diff is exactly the one above)
4. GUARDS:
```
 Test Files  3 passed (3)
      Tests  33 passed (33)
```
5. UNIT `npm test -- src/export` (log `FX-9-logs/unit-export-2.log`):
```
 Test Files  49 passed | 1 skipped (50)
      Tests  469 passed | 1 skipped (470)
```
   The one skipped case is `src/export/typst/realProject.test.ts` ("exports the throwaway project for the native Typst check", `it.skipIf(!folder)`), a file card FX-3 created, not this card's. First run (`unit-export.log`) had two PDF tests time out at 5 s (`document.test.ts` "creates PDF pages with explicit page breaks and bibliography", `pageNumbers.test.ts` "absent position draws exactly as bottom-right") with the machine's load average at 427; both files passed alone (59 passed) and the whole folder passed on the second run above. Neither touches the Word code.

## Mac-only check
- Hand-test line 8 (FX-d): export the Chicago book (roman front pages, endnotes, "page X of Y") to Word and open it in Word; let Word update fields; the body's last page reads "page N of N", counting the endnotes' pages, never "page 3 of 1". Then a Chicago project with a title page, no front matter, endnotes: the last page reads "page N of N" (Word's page count less the title page). Pages may also show it; if Pages does not work formula fields out, write it down.

## Document lines
- docs/limitations.md: "Word, page X of Y with endnotes at the end: Y is Word's own count of the body's pages (after roman front pages) or of the document's pages less the title page; Word works it out when it opens the file and may ask to update fields. Footnote documents keep the bookmark on the last line of the body."
