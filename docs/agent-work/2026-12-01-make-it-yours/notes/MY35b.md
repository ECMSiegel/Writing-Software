# MY35b (T445): repairs from the Opus audit of T382

## What changed
- New `src/research/xmlScan.ts`: one forward-scanning tokenizer (indexOf based, cached ">" position, no regex over the file). DTDs, entities and processing instructions are skipped or left literal; only the five standard entities and numeric references are decoded, per text chunk.
- `endnoteImport.ts`: records and fields come from the tokenizer. Authors only from `<authors>`; `<secondary-authors>` become CSL `editor`; `<tertiary-authors>` are dropped; for an Edited Book the `<authors>` are editors.
- `risImport.ts`: container from T2, then JO/JF/JA/BT; A2 and ED become `editor`; SN is stored as ISBN only for BOOK/CHAP/EDBOOK. For other types SN is an ISSN and is dropped (Source has no ISSN field). EDBOOK now maps to `book`.
- `pdfDetails.ts` keeps its outside shape (`pdfDetails(bytes)`, plus an optional `{ timeoutMs }`), no caller changed. The slow `PDFDocument.load` and the XMP read live in `pdfDetails.worker.ts` (same entry pattern as `prose.worker.ts`). After 3 s the worker is ended and `{}` is returned; a damaged PDF still throws "This PDF could not be read."; with no Worker (unit tests) it runs inline.
- Owner decision (coordinator, 2026-12-02): the PDF creation date is no longer used as the year. The year comes only from an XMP publication date (prism:publicationDate, dc:date, xmp:CreateDate); otherwise empty. Test added; the old test's expected year removed.
- Unknown RIS and EndNote tags are dropped.

## Failing before the fix
- Editors/RIS tests: saved in `node_modules/.cache/personal-word-beta/T445-before/before.txt` (EndNote creators had the editor as a second author; RIS `container` undefined).
- Hostile EndNote inputs, old regex code, audit probe `redos.test.ts` (prior to my edits): `<record ` repeated 160 KB took 17.6 s, 320 KB took 59.7 s; unclosed `<record>` 320 KB 37.0 s; unclosed `<title>` 280 KB 29.7 s. My 5 MB versions of these did not finish in 100 s on the old code (stopped by hand). XMP probe numbers are the audit's (3.3 s at 100 KB, 101 s at 400 KB); I did not rerun them.
- After: 5 MB repeated `<record ` 3 ms, 5 MB unclosed `<record>` about 200 ms, unclosed `<title>` about 150 ms, 2 MB XMP packet a few ms (timings vary with machine load).
- Worker tests and the creation-date test were written together with the code; not seen failing separately (the first run of the test file failed to import before the code existed).

## Checks
- `npx vitest run src/research`: 23 files, 283 tests pass.
- `npx tsc -b`: only `src/app/overlays/MenuBridge.tsx(15,18)` TS2554, not a file of this task.
- Not run: browser/Playwright (no caller changed), real Worker in a browser (only a stubbed Worker in unit tests; the worker file bundling under vite was not built).

## Repair, 2026-12-02
Opus review rejected T445 with seven changes; all made, plus the broken-record fix.
1. Field lists grow with `push` (EndNote reader and XMP reader); 5 MB many-same-field tests added.
2. `xmlScan.ts` keeps a stray "<" inside the surrounding text run (one text piece, not one per "<"); `xmlUnescape` returns at once when a piece has no "&". Tests: 5 MB of "<" and of "< " in the scanner and inside a title.
3. `pdfDetails.ts` reads inline only when `typeof Worker === "undefined"`; if `new Worker` throws it returns `{}`. Test with a throwing constructor.
4. `xmp:CreateDate` removed from the XMP reader; the year comes only from prism:publicationDate or dc:date. Test: a packet holding only xmp:CreateDate gives no year. (The coordinator should record this decision in team/DECISIONS.md; the reviewer found it missing.)
5. Timing bounds are now 4 s (was 1 s) in every hostile-input test; the old quadratic code took tens of seconds, so they still fail on it. Measured alone the 5 MB unclosed `<record>` takes about 0.2 to 0.9 s.
6. RIS EDBOOK: AU/A1 are editors.
7. EndNote secondary-authors become editors only for Book Section, Book Chapter, Conference Paper and Conference Proceedings; dropped for Book and Edited Book (EndNote calls that field "Series Editor"). Based on my memory of EndNote's reference-type field table, not checked against EndNote itself.
Extra: an open field ends at `</record>` (keeps the partial text), so a broken record no longer swallows the next one; test expects two sources.

Failing before (output in node_modules/.cache/personal-word-beta/T445-repair/before-*.txt): RIS EDBOOK editors, stray "<" folding, broken-record, and series-editor tests failed. The 5 MB many-same-field, "<" flood, throwing-Worker and CreateDate tests did not finish: the runs were killed at 90 s (the old code is quadratic or ran the read on the main thread), so those are "hung", not a clean assertion failure.
After: `npx vitest run src/research` three times in a row: 23 files, 303 tests pass each time. `npx tsc -b` clean.
Not done: real-Worker browser run (MY49 must add it when it wires pdfDetails); `.enw` and a creator cap for RIS were left as the reviewer's follow-ups.
