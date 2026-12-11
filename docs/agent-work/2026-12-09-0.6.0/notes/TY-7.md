# TY-7 notes (board task T723, worker b4-ty4)

Status: in review. CLAIMED, not VERIFIED.

## What changed
- `src-tauri/src/typst/template.typ`: `para(b)` now lays out three kinds: `paragraph`, `heading` and `code`; `blocks()` also draws `pageBreak` (`pagebreak()`). The outer wrapper of a text block is `block(width: 100%, sticky: keep, inset: (left: indentLeft, right: indentRight))` (it replaces TY-6's `pad(block(..))`, because `sticky` only works on a page-flow child and `pad` hid the block from the flow). `keep` is true for a heading or a block with `keepNext`. A heading is a real `heading(level, outlined)` element inside the paragraph; a show rule draws it bold at body size (`show heading: it => text(weight: "bold", size: size, it.body)`), with no numbering. Code is `raw(text, block: true)` in `S.font.mono` at body size (a show-rule for `raw` resets Typst's own 0.8 em size and its DejaVu font), `set raw(tab-size: 4)`, left to the block's alignment. Text blocks set `costs: (orphan: 100%, widow: 100%)`. Hyphenation, the Arabic and Hebrew chain and right-to-left direction were already in TY-6's template and are only tested here.
- `src-tauri/src/typst_export.rs`: one `#[cfg(test)] mod tests_blocks;` line.
- New: `tests_blocks.rs` (12 tests), `fixtures/blocks.json`, `fixtures/rtl.json` (the trial's `docs/rtl.json` re-expressed in D8's shape: lang, dir, runs, trimmed to our fonts; the Thai and font-by-name cases of the trial are TY-5's).

## Fail-first
Step 1 (log `TY-7-logs/cargo-fail.log`): the 12 tests against TY-6's template (the new template kept aside, TY-6's put back for the run, then restored). 8 FAILED, 4 passed:
```
code_block_keeps_tabs_blank_lines_and_indents ... FAILED (no word "plain": a code block drew nothing)
heading_never_ends_a_page ... FAILED   headings_are_bold_at_body_size ... FAILED (no HEADWORD: a heading drew nothing)
keep_next ... FAILED (with 53 lines before it KEEPME is on page 1 and its follower on page 2)
page_break_starts_a_new_page ... FAILED (AFTER on page 1, left 1 right 2)
the_blocks_fixture_compiles_and_is_kept_for_a_person ... FAILED (heading text missing)
the_heading_sweep_notices_a_heading_that_is_not_sticky ... FAILED (the TY-6 template has no sticky to switch off)
widow_and_orphan ... FAILED (with 53 lines before it the paragraph splits [1, 5])
block_quote ... ok   hyphenation ... ok   lists ... ok   right_to_left ... ok
```
The card says all ten fail; four already passed because TY-6's template had paragraphs, indents, markers, hyphenation and the fallback chain. They stay as guards.
Sticky proof (card: "(b) shown to fail with `sticky: false` on a copy"): the test `the_heading_sweep_notices_a_heading_that_is_not_sticky` replaces `sticky: keep,` with `sticky: false,` in a copy of the template (in memory) and runs the same sweeps. Printed: `sweep on a non-sticky copy: Some("with 51 lines before it the heading is the last line of page 1")`; the keep-with-next sweep also fails on the copy.

## Check output (CARGO, `--nocapture`, log `TY-7-logs/cargo-pass2.log`, exit 0)
`test result: ok. 36 passed; 0 failed` (typst_export: 12 here, 14 of TY-6, 5 engine, 5 fonts). Every test in tests_blocks `ok`: block_quote, code_block_keeps_tabs_blank_lines_and_indents, heading_never_ends_a_page, headings_are_bold_at_body_size, hyphenation (6 hyphenated line ends with hyphenation on, 0 off), keep_next, lists, page_break_starts_a_new_page, right_to_left, the_blocks_fixture_compiles_and_is_kept_for_a_person, the_heading_sweep_notices_a_heading_that_is_not_sticky, widow_and_orphan. Full Decision-10 command (the whole tree), `TY-7-logs/cargo-full.log`: `test result: ok. 197 passed; 0 failed; 2 ignored`.
Acceptance greps: `grep -c "sticky" src-tauri/src/typst/template.typ` prints 2 (lines; the card asks at least 2); `grep -c "eval\|read(\|include" ...` prints 0; `git status --short src-tauri/Cargo.toml` prints nothing.
Measured: a letter page holds 54 single lines; code lines 12.0 pt apart, two blank lines add 24.0 pt (36.0 from "Tabbed" to "eight"), a tab at line start is 28.8 pt (four Courier New spaces at 12 pt), the eight-space line starts 57.6 pt right; the sweeps (page one and page two, 13 line counts each) found no heading or keep-next block at a page end.

## Differences between card/plan and code
1. **D11's costs line is wrong for body text.** D11 says `costs: (orphan: 0%, widow: 100%)`. In Typst 0.15 (`typst-layout/src/flow/collect.rs`, `prevent_orphans = costs.orphan() > 0`) a 0% orphan cost turns orphan control OFF. Test (c) failed with it (a six-line paragraph split 1 + 5). TY-6's page-wide setting is left as it is; text blocks set orphan 100% and widow 100% themselves. The trial's reason for 0% (a note entry stays on the page before its paragraph) is TY-9's to re-check for notes. Told to the coordinator by `msg`.
2. `raw(..., tab-size: 4)` as an argument is ignored by Typst 0.15 (it reads the tab size from the style chain only); a tab at line start came out two spaces wide. `set raw(tab-size: 4)` is used.
3. Raw's own show-set (0.8 em, DejaVu Sans Mono, not on this Mac) is overridden by a `show raw: set text(..)` rule; code is body size, in Courier New (the card's mono face), as the card says.
4. rtl.json keeps the trial's mixed-script paragraph, Arabic and Hebrew paragraphs and Greek and Cyrillic; the trial's per-font, Thai and restricted-font cases belong to TY-5.
5. The RTL text check squeezes spaces: poppler's word order for Hebrew is right in this run (`שלום עולם`), and pointed Hebrew and lam-alef are not tested here (TY-15). Poppler reads the Arabic as "السالم" (no lam-alef), which the test does not use.

## Mac-only check
- Open `/var/folders/rw/ltqyk83j3c5041kpmmr0dk000000gp/T/typst-blocks-fixture.pdf` and `.../typst-rtl-fixture.pdf` in Preview (paths printed by `cargo test --nocapture`; rewritten by the test). Check: bold headings at body size; bullets at 18 pt and 36 pt with wrapped lines not hanging; a block quote indented; the code block in Courier with tab, blank lines and indent; a page break before the last heading; Arabic and Hebrew lines flush right and drawn the right way round (not mirrored, no doubled letters); Greek and Cyrillic. I rendered both with `pdftoppm` and looked: all as expected. Not opened in Preview or in the app.

## Document lines
- `docs/limitations.md`: "In the Typst PDF engine a heading is bold at body size (as in the classic engine); a heading or a block kept with the next never ends a page, and a paragraph never leaves a single line at the end or the start of a page. A code block is drawn in Courier New with tabs as four spaces."
