# TY-9 notes (board task T725, worker b5-ty8)

Status: in review. CLAIMED, not VERIFIED.

## What changed
- `src-tauri/src/typst/template.typ`:
  - `run-content`: a run with `note: k` becomes `footnote(numbering: _ => [#n.number], body)`. The body is the note's paragraphs; paragraphs after the first start with `parbreak()` and a 12 pt gap (today's 12 pt first-line indent). The body is set with the reference block's language, direction and font chain.
  - A `footnote.entry` rule and show rule: short rule (100 pt, 0.5 pt) above the notes, "N. " then the text at 10 pt on a 12 pt pitch (line box 10 pt, leading 2 pt, 2 pt between a note's paragraphs), 4 pt between entries, entry numbers as the model gave them (explicit, not counted). A note too long for the room left continues on the next page (Typst's own behaviour).
  - `para`: a paragraph that holds a footnote reference now has orphan control OFF (widow control stays on) and, when it has no right indent, is not right-to-left and is not kept with the next block, is laid out straight in the page flow instead of in a block (left indent through `hanging-indent`). See "Footnotes and orphan control" below.
  - Bibliography after the body: `pagebreak(weak: true)`, the title in bold (`bibliography.title`), each entry a `par(hanging-indent: 36pt)` followed by 10 pt, bold when `heading` is true; nothing when the data holds none.
- `src-tauri/src/typst_export.rs`: one `mod tests_notes;` line.
- New: `tests_notes.rs` (14 tests), `fixtures/notes.json`.

## Spike (step 1)
`footnote(numbering: _ => [#n.number], body)` compiles and the number shows in both the marker and the entry (test `footnote_text_and_number`: the entry "7." and the raised 7; `numbers_are_the_models`: 4 and 5, and 1, 2, 1 across a page break). So explicit numbers are used; no counter route and no `sectionStart` run were needed.

## Footnotes and orphan control (coordinator ruling 44 re-checked)
Ruling 44 (TY-7): text blocks set orphan 100% and widow 100%. With that setting, a note is stranded: with 51 filler lines before a long paragraph whose first line holds the reference, the reference is on page 2 and its note on page 1. Measured on the real template (run `TY-9-logs/cargo-pass2.log` after the first fixes) and on a doctored copy by the test `the_note_sweep_notices_orphan_control_and_a_block`:
```
orphan control on: Some("with 51 lines before it the reference is on page 2 and its note on page 1")
in a block, orphan control off: Some("with 52 lines before it the reference is on page 1 and its note on page 2")
```
So there are two separate problems and both are handled in the template:
1. Orphan control on strands the note (the trial's finding stands under ruling 44). Fix: a paragraph with a note reference sets `orphan: 0%` (control off) and keeps `widow: 100%`. Every other text block keeps orphan 100% as ruled.
2. A paragraph inside a `block` that may break also strands its note (Typst only moves a reference's line to the next page, when its note does not fit, if the line is not inside a breakable block: `typst-layout` `flow/compose.rs`, `migratable && !breakable`). Fix: such a paragraph is laid out with no block around it (the "direct" path).
Cost: a paragraph with a note may leave its first line alone at the foot of a page (no orphan control there), and a paragraph with a note AND a right indent, or right-to-left, or kept with the next block, still sits in a block, where the note can land on the page after its reference. Both go in the limitations line below. The card's "Stop and ask if: (d) cannot pass with orphan 0%" did not apply: (d) passes with 0% on the direct path (plain paragraph and list item).
Told to the coordinator by `msg` (ruling 44 changed for note paragraphs).

## Fail-first
Step 2, all tests against TY-8's template (put back for the run; new template restored after the build; log `TY-9-logs/cargo-fail.log`, list `fail-summary.txt`): 9 failed, 3 passed:
```
bibliography_hanging_indent FAILED (no Works)          footnote_text_and_number FAILED (no raised 7 in the text)
long_note_continues FAILED (W0001 appears 0 times)      multi_paragraph_note FAILED (FIRSTPARA)
note_stays_with_its_paragraph FAILED (NOTEWORD)         note_text_is_literal FAILED
numbers_are_the_models FAILED (entry 4. missing)        repeated_reference FAILED (one entry)
the_notes_fixture_compiles_and_is_kept_for_a_person FAILED
a_note_does_not_change_the_line_pitch ok   endnote_mode ok   no_bibliography_when_null ok   (guards: the old template already did these)
test result: FAILED. 3 passed; 9 failed
```
Later failures on the way, each fixed: `multi_paragraph_note` 10.00 pt apart instead of 12 (paragraph spacing inside the entry set to 2 pt); `note_stays_with_its_paragraph` stranded notes as above (orphan off, then the direct path).

## Check output (CARGO)
- Filtered, `typst_export`, `--nocapture` (`TY-9-logs/cargo-pass4.log`): `test result: ok. 64 passed; 0 failed` (TY-1 to TY-8 tests plus 14 here).
- Full Decision-10 command: see "Full run" below.
- The tests: `footnote_text_and_number` (raised number, entry "7." at the page foot, entry words 10 pt: height ratio 0.833 against the body), `a_note_does_not_change_the_line_pitch` (12.00 pt either side of a referencing line), `numbers_are_the_models`, `repeated_reference`, `note_stays_with_its_paragraph` (sweep over the ends of page 1 and 2, plain paragraph and list item), `the_note_sweep_notices_orphan_control_and_a_block` (two doctored copies, in memory), `long_note_continues` (1,500 words, each exactly once, none below the bottom margin, runs over pages 1 to 3, starts on the reference's page), `multi_paragraph_note` (12 pt apart, second starts 12 pt in), `note_text_is_literal` (markup and a `#read(...)` in a note print literally), `endnote_mode`, `bibliography_hanging_indent`, `no_bibliography_when_null`, the fixture test.
- Acceptance greps: see "Full run".

## Differences between card and code
1. D11/card: `orphan: 0%` page-wide is wrong under Typst 0.15 (TY-7, ruling 44); handled as above.
2. Card step 3 says `show footnote.entry/set footnote.entry only as far as the tests need`; used both (the entry look of today's exporter).
3. Card (h): "there are 10 pt of space after each entry": measured 22.0 pt between two one-line entries (12 + 10).
4. The bibliography title has no gap after it, as today's exporter (the entries follow at once).

## Mac-only check
- Open `/var/folders/rw/ltqyk83j3c5041kpmmr0dk000000gp/T/typst-notes-fixture.pdf` (printed by `--nocapture`; rewritten by the test) in Preview: a paragraph with two notes, the second with two paragraphs; a repeated reference with no second entry; a rule above the notes; the bibliography on page 2 with a hanging indent and an italic title. I rendered it with `pdftoppm` and looked: as expected. Not opened in Preview or in the app.
- With the Typst engine chosen (TY-12/TY-14), export a project whose paragraph with a footnote starts near the foot of a page and check the note stands on the same page as its reference.

## Document lines
- `docs/limitations.md`: "In the Typst PDF engine a footnote stands at the foot of the page that holds its reference, in 10 pt, numbered as in the editor; a note longer than the room left continues on the next page. To keep a note with its reference, a paragraph that holds a footnote may leave its first line alone at the foot of a page, and a paragraph with a footnote that is also indented on the right, written right to left or kept with the next paragraph may have its note on the following page. Notes and the bibliography use the body font (the classic engine always used its bundled font)."

## Full run
`TY-9-logs/cargo-full.log` (Decision-10 command, whole tree, exit 0): `test result: ok. 236 passed; 0 failed; 2 ignored`. `grep -c "eval\|read(\|include" src-tauri/src/typst/template.typ` prints 0 (the word `read(` appears only inside test strings, not the template); `git status --short src-tauri/Cargo.toml src-tauri/Cargo.lock` prints nothing.
