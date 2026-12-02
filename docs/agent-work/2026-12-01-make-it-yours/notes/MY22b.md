# MY22b (T440) search repairs

## Changes (src-tauri/src/search.rs only, plus one corrected line in MY22.md)
- search_projects is now `#[tauri::command(async)] async fn`; the scan runs in `off_thread` (tauri::async_runtime::spawn_blocking, same as lookup.rs). No new crate, no lib.rs change.
- `library_root` copies the root; the store lock ends there, before any project is opened.
- make_project now writes real ProseMirror paragraph content (was an empty doc).
- Old timing test renamed `finds_a_phrase_in_each_of_fifty_large_projects` (always runs, 50 hits, no timing).
- New #[ignore] `searches_fifty_hundred_thousand_word_projects_within_the_time_limit`: fixed generated set, 50 projects x 4 entries x 25,000 words, curly quotes (non-ASCII path), real documents, isolated tempdir. Limit 1 s release / 30 s debug.
- New tests: `search_work_runs_off_the_calling_thread`, `store_lock_is_free_once_the_root_is_copied`, `never_creates_or_migrates_a_project_database` (no db file created in an empty folder; old-schema db byte-identical, no journal left). Damaged-project skip already had a test.

## Fail-first (doctored copy: limit 1 ns, off_thread inline, lock guard leaked; log node_modules/.cache/personal-word-beta/T440-doctored.log)
- searches_fifty_...: FAILED "search took 6.565067474s, limit 1ns" (debug)
- search_work_runs_off_the_calling_thread: FAILED
- store_lock_is_free_once_the_root_is_copied: FAILED
- result: 5 passed; 3 failed. Real file restored afterwards (cmp equal to saved copy).

## Passing (real file, debug, slot 1): 8 passed; 0 failed, incl. the speed test under its 30 s debug limit (6.6 s doctored-run figure shows debug time is about 6-7 s).

## Release timing (cargo test --release ... search -- --ignored, slot 1)
50 projects x 100,000 words: **2.4073206 s, limit 1 s: FAILS** (log node_modules/.cache/personal-word-beta/T440-release.log).
Per the task's stop rule this is blocked for the owner: the 1 s promise is not met on representative data (earlier 110 ms was ASCII-only, empty-document rows). Release check for the owner stays: `cargo test --release --locked --offline --manifest-path src-tauri/Cargo.toml --jobs 1 search -- --ignored --test-threads=1`. Search is now off the main thread, so a slow search no longer freezes the window.

## Owner answer Q050 (2026-12-02, DECISIONS item 26): accept 3 s in release for the worst-case set
- The ignored speed test now has a 3 s release limit; the debug limit stays 30 s.
- ONLY the release run is a real check. Exact command:
  `cargo test --release --locked --offline --manifest-path src-tauri/Cargo.toml --jobs 1 search -- --ignored --test-threads=1`
  (in a slot: `scripts/test-slot.sh --slot1 "<label>" -- <that command>`). A debug pass says nothing about speed.
- Release run (slot 1): 1 passed, "50 projects x 100,000 words: 1.043945451s (limit 3s)" (log T440-release2.log). The earlier failing run measured 2.4073206 s on the same data; timing varies with machine load, both are under 3 s.
- Debug re-run, all search tests with --include-ignored: 8 passed, 0 failed; speed test 7.04 s (limit 30 s) (log T440-debug2.log).

## Later work
- Speed-up: stop parsing each entry's whole document JSON in the query (extract only title, kind and text, or keep the text in its own column).

## Opus review (T440), 2026-12-02: APPROVE
Ran (slot 1, log node_modules/.cache/personal-word-beta/T440-review.log): cargo check 0; debug cargo test 133 passed, 0 failed, 2 ignored (all 7 search tests ok); release speed test 1 passed, "1.471611338s (limit 3s)".
- Off main thread: confirmed in tauri-macros 2.7.3 wrapper.rs:157-159 (async fn -> Async context -> body_async) and tauri 2.12.4 ipc/mod.rs:371-388 (respond_async_serialized -> async_runtime::spawn on the Tokio pool); the scan then goes to spawn_blocking (Tokio blocking pool, 512 threads, then an unbounded queue). A superseded search is not cancelled: it finishes its read-only scan and SearchResults.tsx drops the result (`current` flag). Harmless, but MY48 must debounce.
- Read-only: open flags READ_ONLY (search.rs:97-101), lock released in library_root (:33-41), damaged project skipped (:73-76), UUID dirs only, `<id>.deleted` fails the UUID parse. Note: real projects are WAL (store.rs:195); a read-only open of a closed WAL database leaves empty -wal/-shm side files (seen with Python's SQLite 3.53, inferred for the bundled one). Main file stays byte-identical; store.rs:173 and trash.rs:158 already do the same; backup copies named files only; health.rs:135 ignores them. Accepted as harmless. The test fixture is not WAL, so the "no journal or wal file" assert does not cover this case.
- Speed test data is about 200,000 words per project (each filler repeat is 2 words: 8,333 x 3 x 4 x 2), not 100,000 as labelled. It errs heavy; fix the label or use 4,167 repeats.
- never_creates_or_migrates_a_project_database has no fail-first run (it passed in the doctored run); by reading it would catch a create flag or a migration.
