# TY-1 notes (board task T717, worker b3-ty1)

Status: in review. CLAIMED, not VERIFIED. builds used: 2

## Owner's conditions
- The owner answered by button on 2026-12-10: "Yes, keep a copy of 0.5.0 (Recommended)". The 0.5.0 app is kept at `src-tauri/target/release/bundle/macos-0.5.0-kept/Writing Software.app` (17,232 KB). Never touched.
- Two release builds only (BEFORE and AFTER), each through slot 1 with `CARGO_BUILD_JOBS=4` (half the Mac left for the other agents). Nothing opened or ran the app.

## BEFORE build (build 1, tree with the three crates declared but no Typst code)
- Command: `touch src-tauri/src/lib.rs; CARGO_BUILD_JOBS=4 scripts/test-slot.sh --slot1 "TY-1 build 1" -- npm run tauri build` (log: `node_modules/.cache/personal-word-beta/v6/TY-1-logs/build1.log`, exit 0).
- `BEFORE_APP_KB=17052` (`du -sk` of `src-tauri/target/release/bundle/macos/Writing Software.app`; the build says 16.64 MiB)
- `BEFORE_BIN_BYTES=17319240` (`ls -l src-tauri/target/release/folio`)
- Wall time: 1846 s (30 min 46 s), at `CARGO_BUILD_JOBS=4`, with ~18 other agents on the Mac. Front end 6 m 56 s, Rust 21 m 27 s.
- `du -sk dist` after build 1: 5932.
- Reading: the BEFORE app is slightly smaller than the kept 0.5.0 copy (17232 KB): the crates are declared but unused, so the linker drops them (as expected); the difference comes from other approved Wave 1 changes and the fresh build.
- Cargo warning (not mine): `function health_of is never used` in `src-tauri/src/health.rs`.

## What changed
- Created `src-tauri/src/typst_export.rs` (the engine: `EngineError { code, detail }` with `to_wire()`, `compile_pdf(template, json, images, fonts)`, the locked-down World, the command `typst_pdf` with a 64 MiB-stack thread inside `spawn_blocking`, raw bytes back through `tauri::ipc::Response`), `src-tauri/src/typst/template.typ` (smallest template: page, Times New Roman, title heading, each paragraph's runs as plain text), `src-tauri/src/typst_export/tests_engine.rs` (5 tests), `src-tauri/src/typst_export/fixtures/tiny.json`.
- `src-tauri/src/lib.rs`: `mod typst_export;` and `typst_export::typst_pdf,` in BOTH `invoke_handler` lists (`grep -c "typst_export::typst_pdf" src-tauri/src/lib.rs` prints 2).
- The World serves only the compiled-in template, `/doc.json`, `/img/<n>` and the fonts it was given; everything else is `FileError::AccessDenied`. `today()` is fixed 2026-01-01. `Library` sits in a `OnceLock`. JSON is checked with `serde_json` first, so a data error is reported before any compile. Detail text = up to five engine messages joined by "; ", the first with `(template line N)`.
- Deliberately NOT done here (other cards): the fixed list of 14 system fonts, the `fsType` reader (TY-4, D6a, D6c). The engine uses only the fonts passed in.
- Cargo.toml and Cargo.lock untouched: `git diff --stat src-tauri/Cargo.toml src-tauri/Cargo.lock` is empty; `grep -n typst src-tauri/Cargo.toml` shows the three `=0.15.1` lines. No capability change was needed (no command-run was possible without opening the app: see Mac-only check). `tauri::ipc::Response` exists in the locked tauri 2.12.4 (it compiles).

## Fail-first (step 2: the five tests against the stub, log `TY-1-logs/cargo-fail.log`)
```
running 5 tests
test typst_export::tests_engine::a_template_that_reads_a_file_is_refused ... FAILED
test typst_export::tests_engine::bad_json_is_a_data_error ... FAILED
test typst_export::tests_engine::hostile_text_in_data_compiles ... FAILED
test typst_export::tests_engine::tiny_document_compiles ... FAILED
test typst_export::tests_engine::two_runs_give_identical_bytes ... FAILED

failures:
...
test result: FAILED. 0 passed; 5 failed; 0 ignored; 0 measured; 163 filtered out; finished in 0.01s
```
(Each failure message read `internal|not built`, or `left: "internal" right: "compile"` / `"data"`.)

## Check output (CARGO, `--nocapture`, log `TY-1-logs/cargo-pass.log`, exit 0)
```
running 5 tests
test typst_export::tests_engine::a_template_that_reads_a_file_is_refused ... ok
test typst_export::tests_engine::bad_json_is_a_data_error ... ok
test typst_export::tests_engine::hostile_text_in_data_compiles ... ok
test typst_export::tests_engine::tiny_document_compiles ... tiny_document_compiles: 45.758052ms (debug profile)
ok
test typst_export::tests_engine::two_runs_give_identical_bytes ... ok

test result: ok. 5 passed; 0 failed; 0 ignored; 0 measured; 163 filtered out; finished in 0.20s
```
Time of test (a), `tiny_document_compiles`: 45.76 ms, in the DEBUG profile. This includes parsing one font file and the first compile; the fixed-font loading (14 files) is TY-4's to time.
Acceptance greps: see above (2 / three `=0.15.1` lines / empty diff stat). `npx tsc -b` exit 0 before build 2.

## AFTER build (build 2, with the engine, template, tests-free release code and the command) -- builds used: 2
- Before the build: `npx tsc -b` exit 0 (green tree), CARGO green. Command as build 1 with `"TY-1 build 2"`, `CARGO_BUILD_JOBS=4`; log `TY-1-logs/build2.log`, exit 0. It queued behind other agents for slot 1 from 15:52:59 to 16:15:12 (that wait is not build time).
- `AFTER_APP_KB=60016` (the build says 58.60 MiB)
- `AFTER_BIN_BYTES=61316148`
- Wall time once the slot was held (16:15:12 to 16:18:31): 199 s (3 min 19 s) at `CARGO_BUILD_JOBS=4`: front end 30 s, Rust 2 min 02 s. This is short because build 1 had already compiled the three crates in release mode (declared, unused); only the `folio` crate was recompiled and linked.
- `du -sk dist` after build 2: 8892 (build 1: 5932).
- `typst_pdf` found in the new binary with `strings` (count 1; in the kept 0.5.0 binary: 0), so the engine really is linked in: growth is not removed by the linker.

## Growth
- App growth (AFTER_APP_KB minus BEFORE_APP_KB): 60016 - 17052 = 42964 KB = 41.96 MB. Limit is 61440 KB: NOT exceeded, no stop. Versus the kept 0.5.0 app (17232 KB): +42784 KB.
- Binary growth: 61316148 - 17319240 = 43,996,908 bytes = 41.96 MiB (the app bundle is the binary plus a few small files, so the two figures agree).
- Plain warning: other cards changed the front end between the two builds. `du -sk dist` rose from 5932 to 8892 KB (+2960 KB raw; the front end is compressed inside the binary, so its real share of the growth is smaller, unmeasured). So the app-size growth above is the binary growth, which is the Typst engine plus that front-end drift. The engine alone is somewhat under 41.96 MB; a clean measure would need a third build, which the owner did not allow.
- Limitations line (ready to paste): "The Typst PDF engine adds about 42 MB to the app (0.5.0 was 17 MB; 0.6.0 with the engine is about 59 MB, measured on a work-in-progress build)."

## Mac-only check
- Not run (nobody may open the app). Needs the Mac app: call the command `typst_pdf` once from the real app (via TY-12/TY-14's Export with PDF engine = Typst) and check that no capability/permission error appears. The card's stop rule "a command run reports a missing capability permission" is therefore UNTESTED; other app commands here need no capability entry.
- Mac-only check: the fonts (`Times New Roman.ttf` under `/System/Library/Fonts/Supplemental/`) were read by the cargo tests on this Mac; the debug 45.76 ms figure is not a release or app figure.

## Document lines
- `docs/limitations.md`: the line above about +42 MB. Also: "Typst PDF engine: Mac app only; the browser preview keeps the Classic engine."
- `THIRD_PARTY.md` / licences: FIN cards (W0-P already added the crate licence entries).

## Differences between card and code
- None that blocked a step. The card says logs go in the scratchpad; the owner's message put them in `node_modules/.cache/personal-word-beta/v6/TY-1-logs/`.
- Card step 1 says BEFORE is measured on "no Typst code": true (the crates were unused and the linker dropped them: the BEFORE binary is 17.3 MB).
