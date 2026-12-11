# TY-6 notes (board task T722, worker b4-ty4)

Status: in review. CLAIMED, not VERIFIED.

## What changed
- `src-tauri/src/typst/template.typ`: the real fixed template (TY-1's minimal one replaced). Reads `/doc.json` as data only. Order: `doc`, `S`, a `layouts` dictionary (entry `default`, a function returning the page arguments; `layout.id` picks it, D12), `set document/page/text/par/block`, `chain(b)` (font chain of D6a per block `lang`), `run-content(r, b)` (tab = `h(36pt)`, `br` = `linebreak()`, bold, italic, underline, strike, highlight, colour, run size, run font, `sup`), `para(b)`, `blocks(bs)` (paragraphs only; every other kind draws nothing until TY-7 to TY-11). The document title is no longer printed (it is only the PDF's title property).
- `src-tauri/src/typst_export.rs`: three `#[cfg(test)] mod` lines (`tests_base`, `tests_support`, plus the existing ones).
- New: `tests_support.rs` (helpers: `pdf_text`, `pdf_words` + `Word`, `pdf_fonts`, `pdf_images`, and builders `document`, `paragraph`, `text_paragraph`, `with`, `compile`, `compile_ok`, `lines`, `keep_for_a_person`), `tests_base.rs` (14 tests), `fixtures/base.json`, `fixtures/hostile.json` (the 22 strings of `research/trial-sources/typst/docs/hostile.json`, plus one tab case).
- Because the real template reads `settings`, three earlier files are updated (registered with `files add`, nobody held them; Decision 7): `fixtures/tiny.json` now has the full D8 shape, `tests_engine.rs` builds its hostile document with `document(..)`, `tests_fonts.rs` builds the empty document with `document(vec![])`. No assertion of those tests changed.
- poppler (`pdftotext`, `pdffonts`, `pdfimages`) was already installed at `/usr/local/bin`: no brew install was needed.

## Fail-first
Step 1, the 12 base tests of the card (plus the two extra checks and the engine and font tests) against TY-1's minimal template (log `TY-6-logs/cargo-fail.log`): 9 of the base tests failed, 14 tests passed:
```
alignment ... FAILED (centred line: 124.19 is not within 2 of 306.00)
body_font_family ... FAILED (no Arial face ... only TimesNewRoman)
br_starts_a_new_line ... FAILED (no word "Alpha": the old template drew only text)
empty_paragraph_keeps_a_line ... FAILED (two double-spaced paragraphs: 22.35 is not within 0.5 of 24.00)
first_line_indent_and_side_indents ... FAILED (first-line indent: 0.00 is not within 0.5 of 36.00)
line_pitch_is_font_size_times_spacing ... FAILED (pitch at spacing 2: 20.00 is not within 0.5 of 24.00)
marks ... FAILED (no italic face)
space_before_and_after ... FAILED (two single-spaced paragraphs: 22.35 ...)
tab_is_a_half_inch_gap ... FAILED
text_comes_out_in_order ... ok   hostile_strings_print_literally ... ok   the_base_fixture_compiles... ok   the_hostile_check_catches_a_template_that_evals ... ok
test result: FAILED. 14 passed; 9 failed
```
Differs from the card ("every test fails"): (a) `text_comes_out_in_order` and (k) `hostile_strings_print_literally` also pass on the old template, because it printed plain text too; they guard the new template against regressions. For (k) the card asks for a doctored template: `the_hostile_check_catches_a_template_that_evals` compiles a doctored template (kept inside the test, never in the repo) that does `eval(r.text, mode: "markup")` against the same fixture and asserts the same checker rejects it. Printed verdict: `Err("compile failed: compile|failed to load file (access denied) (template line 2)")`.

## Check output (CARGO)
Final `typst_export` run (`TY-6-logs/cargo-pass4.log`, exit 0, `--nocapture`): `test result: ok. 24 passed; 0 failed`, each test `ok`: tests_base (alignment, body_font_family, br_starts_a_new_line, empty_paragraph_keeps_a_line, first_line_indent_and_side_indents, hostile_strings_print_literally, line_pitch_is_font_size_times_spacing, marks, space_before_and_after, tab_is_a_half_inch_gap, text_comes_out_in_order, the_base_fixture_compiles_and_is_kept_for_a_person, the_hostile_check_catches_a_template_that_evals, the_hostile_check_notices_text_that_was_turned_into_markup), tests_engine (5), tests_fonts (5). Full Decision-10 command (the whole tree): `TY-6-logs/cargo-full2.log` `test result: ok. 185 passed; 0 failed; 2 ignored` (exit 0). Template checks: `grep -c "eval\|read(\|include" src-tauri/src/typst/template.typ` prints 0; `git status --short src-tauri/Cargo.toml src-tauri/Cargo.lock` prints nothing; `lib.rs` is untouched by this card (`git status` shows it modified only by TY-1's approved lines).
Measured values (from the test output): body word y 91.28..102.19 (height 10.91), raised word y 91.00..98.64 (height 7.64): the raised word is smaller and its baseline-side edge (`y_max`) is higher.

## What went differently from the card
1. **First-line indent.** Text laid out in a `block` with only a `set par(first-line-indent ...)` rule is NOT indented (measured with nine small variants in `cargo-pass2.log`: V2, V3, V4, V6 and V8 all gave line0 x 72.0 = line1 x 72.0; the same rule at the top level of the page gave 108.0). An explicit `par(first-line-indent: (amount: .., all: true), ...)` element inside the block does indent (`cargo-exp2.log`: P1, P2, P4, P5 gave 108.0 against 72.0). The reviewer-side advice that pointed at the explicit `par` is why. The template now follows the card (an explicit `par(...)` carries `leading`, `justify` and `first-line-indent`). Test (c) passes. A first draft used a fixed `h()` gap instead; it was removed.
2. **Space before and after are additive.** The card says `block(above:, below:)`, which collapses to the larger of two neighbouring gaps. Today's exporter adds a blank height for each, so the template uses fixed `v()` gaps (test (h): 6 after plus 12 before gives 18, as today). Sent to the coordinator by `msg`.
3. **Every line is one pitch tall.** Typst puts leading only between the lines of one paragraph, and paragraph spacing is 0, so two consecutive paragraphs would sit one line box (12 pt) apart at double spacing. A trailing `v(leading)` after each paragraph makes the last line take its leading too, as today's exporter does (tests (b) and (i): 24 pt at double spacing, across paragraphs and across an empty paragraph).
4. `layouts` comes after `doc` and `S` in the template (a closure cannot use a name defined after it, and the page rule needs `S`). The function the card calls `runs(rs, ...)` is `runs(rs, b)`; `run-content(r, b)` is one run.
5. A raised run keeps the card's measure: `y_min` and `y_max` of a raised word are both smaller than the body word's (91.00 against 91.28, and 98.64 against 102.19, in the first run; the final run printed 103.40 against 103.68 and 111.04 against 114.59), and its box is smaller. Test (e) asserts all three. A raised run that also has its own size is shrunk too (the raised mark sits inside the size wrap; asserted with a `sized` word). The raised run has its own `top-edge: 0.6em` so a superscript does not make its line taller.
6. Added tests beyond the card: run size 18 is taller than the body; `the_hostile_check_notices_text_that_was_turned_into_markup` (a doctored template that compiles but evaluates only `*not bold*`: verdict `Err("the string \"*not bold*\" was not printed literally")`, so the literal-text check itself fires, not only the compile-error path); `the_base_fixture_compiles_and_is_kept_for_a_person` (keeps `base.json` as a PDF in the temp folder for the Mac-only check). 14 tests in `tests_base.rs`, 24 `typst_export` tests in all.
7. The first `cargo` run of this card failed to compile because `tests_base.rs` had not been written (a shell command chain stopped early); rewritten, no effect on results. Typst `hyphenate: S.hyphenate` is set in the template already (D11 page rules); TY-7 tests it.
8. For TY-7 (heads-up): a paragraph is `pad(block(par(..)))`. `sticky: true` and `keepNext` act on a top-level flow child, which `pad` hides; TY-7 should make the outer wrapper the block (for example `block(inset: (left: .., right: ..))`) when it adds headings and `keepNext`.

## Mac-only check
- Open `/var/folders/rw/ltqyk83j3c5041kpmmr0dk000000gp/T/typst-base-fixture.pdf` in Preview (the path `cargo test ... --nocapture` prints; the file is rewritten by the test) and check: a bold and an italic word, a tab gap, a line break, a justified paragraph at 1.5 spacing, an empty line, a centred line, underline, strike, yellow highlight, red text, a large word, a raised "2", an indented quote. I rendered it with `pdftoppm` and looked: all present. Not opened in Preview and not run in the Mac app.
- Fonts come from the Mac (`Times New Roman` etc.); this card needs no app run.

## Document lines
- `docs/limitations.md`: "In the Typst PDF engine, space before and after a paragraph add up (as in the classic engine); a first-line indent is applies to left, start-aligned and justified text only (Typst's own rule). Links stay plain text."
