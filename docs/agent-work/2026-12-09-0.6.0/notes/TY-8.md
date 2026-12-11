# TY-8 notes (board task T724, worker b5-ty8)

Status: in review. CLAIMED, not VERIFIED.

## What changed
- `src-tauri/src/typst/template.typ`: added `picture(b)`, `draw-table(t, render)` and two branches in `blocks()`.
  - Picture: `block(width: 100%, sticky: b.keepNext, inset: (y: 6pt), align(center, image("/img/<index>", format, width, height, fit: "stretch")))`. The 6 pt above and below sit inside the block (12 pt taller than the picture, as today's exporter). `fit: "stretch"` because the data already holds the fitted size (the default `cover` would crop).
  - Table: `table(columns, stroke: 0.5pt, inset: 4pt)`; the first `headerRows` rows go in `table.header(..)` (repeats on every page); each cell is `table.cell(colspan, rowspan, ...)` (no `breakable` argument since the repair: Typst's default) holding `render(c.blocks)`, bold for a header cell. `render` is `blocks` itself (passed in), so a table in a cell works. 6 pt gap above and below the table (today's `6` height lines). A body row may split across a page (see Differences 4).
- `src-tauri/src/typst_export.rs`: one `mod tests_tables;` line.
- `src-tauri/src/typst_export/tests_support.rs` (added with `files add`, nobody held it): `find_tool` and `run_tool` are now `pub` (the new tests call `pdfimages -list` and `pdftoppm`). No other change. (First cargo run failed to compile because I forgot `run_tool`; fixed 02:03, told b5-cb16 who hit it.)
- New: `tests_tables.rs` (13 tests), `fixtures/tables.json`.

## Fail-first (stage: TY-7's template put back for the run, new template restored after; log `node_modules/.cache/personal-word-beta/v6/TY-8-logs/cargo-fail2.log`, summary `fail-summary.txt`)
```
test result: FAILED. 0 passed; 13 failed; 0 ignored; 0 measured; 207 filtered out
```
All 13 failed, e.g. `table_in_a_cell: no word OUTERTEXT in []` (the old template drew no table), `table cells: "Quarter" is missing from "A table with ... \n\n\u{c}"`, `the_format_comes_from_the_data: not a JPEG: [37, 80, 68, 70 ...]` (it compiled to a PDF, no error). The sweep test also failed there because `sticky: b.keepNext,` did not exist yet. (The first fail-first attempt, `cargo-fail.log`, did not compile: private `run_tool`.)

## Check output (CARGO)
- Filtered run, `TY-8-logs/cargo-pass1.log`: `test result: ok. 13 passed; 0 failed`. Printed measurements: `colWidths [100, 200]: column starts 156.00 apart`; picture 100 x 50 pt covers x 256.00 to 356.25, y 90.00 to 140.25 (width 100.25, height 50.25 at 4 px per pt; centred: left gap 184, right gap 183.75; top = 72 + 12 line + 6 gap = 90); sticky proof: `sweep on a non-sticky copy: Some("with 44 lines before it the picture is on page 1 and its caption on page 2")`.
- Full Decision-10 command (all tests): see "Full run" below.
- Acceptance greps: `grep -c "eval\|read(\|include" src-tauri/src/typst/template.typ` and Cargo files (see below).

## Tests (tests_tables.rs)
(a) `table_cells_in_order`; (b) `column_widths`; (c) `merged_cells` (colspan 2 and rowspan 2, positions checked); (d) `header_row_repeats` (60 rows, header words once on every page the table touches, `headerRows 0` repeats nothing, header cells bold, body cells not); (e) `table_in_a_cell`; (f) `cell_content` (heading bold, list marker at its indent, two paragraphs, order); (g) `image_is_drawn` (1 PNG, then 2); (h) `image_size_and_centre` (the page is drawn by `pdftoppm` at 288 dpi and the red pixels measured); (i) `caption_stays_with_image` (sweep over the ends of page 1 and 2, and it asserts the picture really moved to the next page at least once) plus `the_caption_sweep_notices_a_picture_that_is_not_sticky` (a copy with `sticky: false`); (j) `a_missing_image_index_is_a_compile_error` (code `compile`); extras: `the_format_comes_from_the_data` (PNG bytes called "jpeg" are refused), `the_tables_fixture_compiles_and_is_kept_for_a_person`.
JPEG: no decodable small JPEG exists in the repository (`media-fixtures.ts` `tinyJpeg` is header only), so a JPEG is not drawn in a test; only that `format` is honoured.

## Differences between card and code
1. **Column widths (card step 2(b), step 3).** The card says `colWidths [100, 200]` gives starts 100 pt apart and `columns` "from `colWidths` (points)". Today's exporter (`src/export/pdf/tables.ts`, `(w / total) * width`) and the model (`src/export/document/tables.ts`, relative shares) treat the numbers as SHARES of the text width. The template uses `w * 1fr`, so [100, 200] gives 156 pt and 312 pt (starts 156.00 apart, measured). A test with widths adding up to the text width ([100, 368]) shows points are kept in that case. Reason: reproduce today's tables and never run past the margin. Sent to the coordinator by `msg`.
2. The card says tests (g), (h): "pdf_images ... within 0.5 pt, read from `pdfimages -list` or the page's drawn box". Neither gives a point size to 0.5 pt (ppi is rounded), so the page is rendered and measured; width 100.25 (limit 0.5), height 50.25.
3. Spike (step 1): `image("/img/0", format: "png")` reads the World's virtual file; no stop needed.
4. **The row rule (repair).** The card's cell form, `table.cell(colspan, rowspan)`, is used: Typst's default makes a body row with automatic height breakable, so a row that does not fit the rest of the page is split across the page and a row taller than a whole page runs on over as many pages as it needs, losing no words. This differs from today's exporter, which never splits a row (it moves the row group to the next page) and refuses a row taller than a page with an error (`src/export/pdf/tables.ts:94-97`). The first version (`breakable: false`) kept rows whole but drew a row taller than a page past the page foot with no error: 1,500 words in one cell came back as 708 words, the lowest ending at 784.19 pt on a 792 pt page (log `TY-8-logs/repair-failfirst.log`). Header rows are not affected (they repeat whole).

## Limitations (rows split across pages)
In the Typst engine a table row may be split across a page break, so the two halves of a cell's text can sit on two pages; today's exporter keeps a row whole (and refuses one taller than a page). A row taller than a page is drawn in full over several pages.

## Limitations (header row)
A header row repeated on the next page worked with a plain header row. A header row with a cell that has a rowspan reaching past the header was not tried (the data module's row-group rule keeps such rows together, as the old exporter did). Not tested: record only.

## Mac-only check
- Open `/var/folders/rw/ltqyk83j3c5041kpmmr0dk000000gp/T/typst-tables-fixture.pdf` (rewritten by the test; printed with `--nocapture`) in Preview: a table with a header row, a merged-across cell, a two-tall cell, a nested table, a list and two paragraphs in cells; a red picture centred with its caption under it; a 60-row table whose header repeats on the second page. I rendered it with `pdftoppm` and looked: all as expected. Not opened in Preview or in the app.

## Document lines
- `docs/limitations.md`: "In the Typst PDF engine a table row may be split across a page break (a row taller than a page runs on over the next pages, with nothing left out), and a header row repeats on every page the table runs onto; a table inside a table cell is drawn (the classic engine refuses it). Pictures are drawn at the size the page layout gives them and centred; a picture marked 'keep with next' never ends a page, so its caption stays with it. Column widths are shares of the line, as in the classic engine."

## Full run
`TY-8-logs/cargo-full.log` (Decision 10 command, whole tree, exit 0): `test result: ok. 221 passed; 0 failed; 2 ignored`. Acceptance greps: `grep -c "eval\|read(\|include" src-tauri/src/typst/template.typ` prints 0; `git status --short src-tauri/Cargo.toml src-tauri/Cargo.lock` prints nothing.

## Repair (b5-repair, after b5-rev-a's rejection)
1. **Rows taller than a page.** `src-tauri/src/typst/template.typ`, `draw-table`: `breakable: false` removed from `table.cell(...)` (the card's form; Typst's default), and the comment above it now says a body row may split across a page. New tests in `src-tauri/src/typst_export/tests_tables.rs`:
   - `a_row_taller_than_a_page_loses_no_words`: a one-cell table holding 1,500 distinct words (`W0001` ... `W1500`); every word must appear exactly once and none may end below 720 pt (letter, 1 inch bottom margin; 0.5 pt allowance).
   - `the_tall_row_check_notices_a_row_that_may_not_split`: the same check on an in-test copy of `TEMPLATE` with `breakable: false` put back (`TEMPLATE.replace`), which must report a problem (the negative control; the shared template file was never swapped).
   - Fail-first (new test against the unfixed template; `scripts/test-slot.sh --slot1 "T724" -- cargo test ... -- --test-threads=1 a_row_taller_than_a_page`, log `TY-8-logs/repair-failfirst.log`):
     ```
     1,500 words in one cell: 708 words read back over 2 page(s), lowest word bottom 784.19 pt
     panicked at src/typst_export/tests_tables.rs:252:9:
     W0709 appears 0 times
     test result: FAILED. 0 passed; 1 failed; 0 ignored; 0 measured; 223 filtered out
     ```
   So the reviewer's finding reproduced: with unbreakable rows, 792 of the 1,500 words were drawn off the page or not at all.
2. **Notes.** The row rule is now Differences item 4; "Limitations (rows split across pages)" added; the `docs/limitations.md` line in Document lines and the Table line under What changed corrected to what the template now does.
3. **Unused helper.** `header_cell` removed from `tests_tables.rs` (nothing used it); the compiler warning for it is gone. The one warning left in the run, `function health_of is never used` (`src-tauri/src/health.rs:20`), was in the first run too and is not this task's file (`owner` says unowned).
- CARGO (full Decision-10 command, slot 1, released status=0; log `TY-8-logs/repair-cargo-full.log`): `test result: ok. 223 passed; 0 failed; 2 ignored` (221 before plus the two new tests), both new tests `ok`.
- Mac-only check (added): export a document with a table whose one cell holds more than a page of text through the Typst engine (once wired) and check in Preview that the text runs onto the next page with nothing missing.
