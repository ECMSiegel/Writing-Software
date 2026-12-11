# TY-4 notes (board task T720, worker b4-ty4)

Status: in review. CLAIMED, not VERIFIED.

## What changed
- Created `src-tauri/src/typst_export/fonts.rs`: the fixed list of 14 files (D6a order: Times New Roman, Arial, Courier New each regular/bold/italic/bold italic from `/System/Library/Fonts/Supplemental/`, then `GeezaPro.ttc`, `ArialHB.ttc`), loaded once into a `OnceLock` (`base() -> &'static BaseFonts`, fields `fonts`, `missing`, `load_time`, `bytes_held`); `fs_type(data, face) -> Option<u16>` (hand-written sfnt/`ttcf` table-directory reader, no crate, every read bounds-checked); `embeddable(data, face)` (false only when `fsType & 0x0002`; unreadable counts as embeddable); `assemble(extra) -> Vec<Font>` (fixed list, then the extra faces in the order given, restricted faces dropped per face); `count_accepted` (test only).
- `src-tauri/src/typst_export.rs`: `mod fonts;` and `#[cfg(test)] mod tests_fonts;`; `compile_pdf` now builds its `FontBook` per call from `fonts::assemble(fonts)` and returns code `fonts` (naming the missing files) when no Times New Roman face exists. `faces_from` (TY-1's stand-in) is removed. The `fonts` argument is now "extra faces". `lib.rs` untouched by me.
- Created `src-tauri/src/typst_export/tests_fonts.rs` (5 tests).
- The fonts are loaded eagerly (cold load far under the 0.5 s line), so the lazy `FontSlot` of the trial was not used.

## Fail-first (stub `fonts.rs` returning empty/None/true; logs `TY-4-logs/cargo-fail.log` and `cargo-fail2.log`)
Run 1 (cargo-fail.log): 3 of 5 failed; (c) and (d) PASSED on the stub: (c) because the empty static is trivially "cached"; (d) because Typst compiles Arabic with no fonts at all (a blank PDF over 1000 bytes). That differs from the card ("(d) fails on the TY-1 compile"). Both tests were strengthened (c: base must hold faces; d: `pdffonts` must list Geeza Pro and Arial Hebrew in the PDF) and the stub run repeated. Run 2 (cargo-fail2.log), the stub, strengthened tests:
```
test typst_export::tests_fonts::a_restricted_extra_face_is_dropped ... FAILED (the copy is really restricted: left None, right Some(2))
test typst_export::tests_fonts::arabic_and_hebrew_compile_with_the_fixed_fonts ... FAILED (no Geeza Pro in the PDF; pdffonts listed no fonts)
test typst_export::tests_fonts::base_is_cached ... FAILED (base() holds no face)
test typst_export::tests_fonts::fixed_list_loads ... FAILED (no fixed face loaded)
test typst_export::tests_fonts::restricted_flag_is_read ... FAILED (fsType 0x0002: left None, right Some(2))
test result: FAILED. 5 passed; 5 failed
```
Another strengthening found on the real code (cargo-pass.log, 9 passed 1 failed): with the chain order of the card, Times New Roman covers Arabic and Hebrew itself, so PDF fonts showed only Times New Roman. (d) now also asks for Geeza Pro and Arial Hebrew by name, which proves both `.ttc` faces load and embed.

## Check output (CARGO with the filter `typst_export` and `--nocapture`, log `TY-4-logs/cargo-pass2.log`, exit 0)
```
running 10 tests
test typst_export::tests_engine::a_template_that_reads_a_file_is_refused ... ok
test typst_export::tests_engine::bad_json_is_a_data_error ... ok
test typst_export::tests_engine::hostile_text_in_data_compiles ... ok
test typst_export::tests_engine::tiny_document_compiles ... tiny_document_compiles: 24.004594ms (debug profile)
test typst_export::tests_engine::two_runs_give_identical_bytes ... ok
test typst_export::tests_fonts::a_restricted_extra_face_is_dropped ... ok
test typst_export::tests_fonts::arabic_and_hebrew_compile_with_the_fixed_fonts ... ok
   (pdffonts: TimesNewRomanPSMT, GeezaPro, ArialHebrew, all "emb yes")
test typst_export::tests_fonts::base_is_cached ... cached base(): 108ns ... ok
test typst_export::tests_fonts::fixed_list_loads ... fixed list: 28 faces, 9485576 bytes held, first load 80.912786ms (debug profile); missing: [] ... ok
test typst_export::tests_fonts::restricted_flag_is_read ... ok
test result: ok. 10 passed; 0 failed; 163 filtered out
```
Only the filtered `typst_export` tests were run (the other 163 are other cards' and TY-4 touches no code they use). The one build warning (`health_of` never used) is not mine.
- `git status --short src-tauri/src/lib.rs` prints ` M`: that is TY-1's approved, uncommitted lines (the `typst_export` module and the two handler entries); TY-4 added nothing there. `Cargo.toml` and `Cargo.lock` show no change.

## Measurements (debug profile; no release test run was possible, see below)
- Cold load of the fixed list: 113.7 ms (run 1 of the real code) and 80.9 ms (final run), 28 faces, 9,485,576 bytes of font files held, every file present (`missing: []`). Cached `base()`: about 100 ns.
- Process resident memory after the load, with the other tests already run in the same process: 38,376 KB (about 39 MB); at the start of the stub run it was 27,768 KB. So the fonts cost roughly 10 MB of resident memory (inferred from two different runs, not an isolated before/after).
- "Over 1 second in a `--release` test run" stop rule: the debug load is 0.08 to 0.11 s and release is not slower than debug, so the rule cannot trigger; a release test run was not made (Decision 10's CARGO command has no release form).
- Both `.ttc` files exist on this Mac, and Typst reads their faces from bytes (family names "Geeza Pro" and "Arial Hebrew"), so none of the stop rules fired.

## Differences between card and code
- Card says (d) fails against TY-1's compile; it passed there (blank-but-valid PDF). Strengthened as above. Card (e) says a synthesised sfnt; a synthesised sfnt does not parse as a font, so it would be dropped even without the check; (e) therefore also patches a copy of the real Times New Roman in memory (sets the restricted bit) and shows the unpatched face is kept and the patched one dropped.
- Card Acceptance says `git status --short src-tauri/src/lib.rs` prints nothing: it prints TY-1's lines (see above).

## Mac-only check
- Not run (no app). Needs the Mac app: export once with PDF engine = Typst (TY-12/TY-14) and check the PDF lists Times New Roman, and that a chosen restricted font (for example Ayuthaya) is refused as today.

## Document lines
- `docs/limitations.md`: "The Typst PDF engine uses a fixed set of Mac fonts (Times New Roman, Arial, Courier New, Geeza Pro for Arabic and Arial Hebrew for Hebrew). A font whose licence forbids embedding is never put in a PDF. Other scripts (Chinese, Japanese, Korean, Thai, Indic) are not guaranteed; a missing letter shows as an empty box."
- `docs/limitations.md` (speed): "The engine reads 14 system font files once each time the app runs (about 0.1 s in a test build, about 10 MB of memory)."
