# MY22c (T454) search tests

## Changes (src-tauri/src/search.rs, tests only)
- Speed test filler: 8,333 -> 4,167 repeats (each repeat = 2 words). Per entry 25,002 words, 4 entries = about 100,000 words a project. Label and doc comment now true.
- Debug assertion in the speed test: the generated project's word count is between 99,000 and 101,000.
- never_creates_or_migrates_a_project_database: the old-schema fixture is now WAL (`PRAGMA journal_mode=WAL`) and closed before the search. After the search: main file byte-identical; the only files allowed beside it are project.sqlite3, -wal and -shm. The old "one file" count is gone.
- Real open flags unchanged (no immutable=1).

## Fail-first (never_creates_or_migrates_a_project_database)
Doctored copy: open flags changed to `OpenFlags::default()` (creates a missing database). Log: node_modules/.cache/personal-word-beta/MY22c-failfirst.log
- Result: FAILED at search.rs:461 "assertion `left == right` failed, left: 1, right: 0" (the empty project folder got a database created in it).
- Restore: the intended file was copied to the scratchpad before the doctoring; after the run it was copied back, and `diff` against that copy shows no differences (the grep shows 0 `OpenFlags::default` in the real file).
- Note: the first restore attempt did not run (the background script was cut off mid-run); I restored by hand straight away, before cargo finished, and the run's own restore was then confirmed by diff.

## Checks
- Debug, `cargo test ... search` (slot 1, log MY22c-debug.log): 7 passed, 0 failed, 1 ignored (speed test); search suite 6.64 s.
- Release, `cargo test --release ... search -- --ignored --test-threads=1` (slot 1, log MY22c-release.log): `50 projects x 100,000 words: 1.31614204s (limit 3s)`, 1 passed.
