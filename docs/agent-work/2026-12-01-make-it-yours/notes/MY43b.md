# MY43b -- Storage health: lock, damaged file, failed state (agent-7ab9, Claude Code (Haiku))

## Files
- `src-tauri/src/health.rs`: `project_health` now takes the read-only connection and the project folder while holding the store lock, drops the lock, then runs `PRAGMA quick_check` and the queries (`handles()` + `health_from()`). `health_of()` (used by tests) calls the same `health_from()`. `quick_check` runs first; a damaged file returns a Health with `check` set to the problem text and `saved_at`/`revision`/`safety_copy_at` as `None`, not an Err. Safety copy picked by `ORDER BY created_at DESC`. Tests added: `a_damaged_database_reports_a_problem_instead_of_an_error`, `the_safety_copy_is_the_newest_before_snapshot_by_time_not_by_row_order`.
- `src/native/health.ts`: `savedAt` and `revision` typed nullable (null when the database could not be read).
- `src/app/HealthPopover.tsx`: `healthRows(health, status, backup, failed = false)`; when the read failed and no health arrived, rows show "Could not be read" instead of "Checking". Removed the extra "Storage check could not be read" row, which repeated that message. A null `savedAt` shows "Unknown".
- `src/app/health.test.ts`: test "says the health could not be read when the read failed"; the savedAt assertion uses a literal time because `savedAt` is now nullable in the type.
- `src-tauri/src/store.rs` and `lib.rs`: not touched. The lock release needed no store change.

## Fail-first evidence
- Vitest, before the popover change (new case only), exact failure:
  `AssertionError: expected [ 'Checking', 'Checking', 'Checking' ] to deeply equal [ 'Could not be read', …(2) ]` ; `Tests 1 failed | 7 passed (8)`.
- Cargo: the two new Rust tests were written before the Rust change but I did not run them against the old code (no stash allowed). By reading the old code: the damaged-file test would hit `.map_err` on the project row and return Err, so `expect` panics; the order test would pick the row with the highest rowid ("Before restoring B", 2026-11-01) instead of 2026-11-30. Not shown by a run.

## Results after the change
- `npx vitest run src/app/health.test.ts src/native/native.test.ts`: `Test Files 2 passed (2)`, `Tests 15 passed (15)`.
- `npx tsc -b`: one error, not in my files: `src/editor/tables.test.ts(331,3): error TS2322` (Record<string, string> vs rowspan union).
- `cargo test --locked --offline --manifest-path src-tauri/Cargo.toml --jobs 1 health -- --test-threads=1`: `test result: ok. 8 passed; 0 failed` (7 health tests and one store test matching the filter). Log: `node_modules/.cache/personal-word-beta/MY43b-cargo-health.log`.
- Full `cargo test --locked --offline --manifest-path src-tauri/Cargo.toml --jobs 1 -- --test-threads=1`: `test result: FAILED. 110 passed; 2 failed; 1 ignored`. The two failures are outside my files:
  - `backup::tests::pruning_removes_only_older_owned_backups_for_this_project`: `Choose to keep 5, 10 or 30 backups.` at `src/backup.rs:484` (backup.rs is modified in the working tree by another task).
  - `search::tests::searches_fifty_hundred_thousand_word_projects_under_one_second`: `search took 3.92512556s` at `src/search.rs:310` (timing assertion; search.rs is modified by another task).
  Log: `node_modules/.cache/personal-word-beta/MY43b-cargo-full.log`.
- Read-only guard: `reading_health_changes_no_file` still passes (no file changes, database bytes unchanged).

## Decisions for the reviewer
- Row 1 ("Last saved") also says "Could not be read" when the read failed. The brief named rows 2-4; leaving row 1 as "Checking" would keep the same forever-state, so I extended it. Easy to revert.
- A damaged database returns `saved_at`, `revision` and `safety_copy_at` as null. The popover then shows "Unknown" for Last saved and "None yet" for the safety copy, which can read as if no safety copy exists. Possible follow-up: a separate "Could not be read" for row 3 when `check` is not "ok".
- The lock is held only while the handles are taken. `read_only` is an open with no queries, so the store lock is held very briefly.
- No CSS changed; no layout budget change.

## Opus review ruling (2026-12-01) -- APPROVED
1. Read-only: confirmed. Opens only through `Store::read_only` (READ_ONLY flags, refuses a missing file, never creates a folder); no write, repair or delete; no unwrap/expect outside tests.
2. Lock: confirmed released. In `project_health` the guard lives only inside the block; `handles` returns an owned `Connection` and `PathBuf` that do not borrow the store, so quick_check and the queries run unlocked.
3. quick_check runs first; a damaged file (bad row or an Err from the pragma) returns Ok with `check` set to the problem. The two new cargo tests would fail on the old code by reading: the store keeps no open connection, so the WAL is checkpointed and the damaged main file breaks the project-row read (old code: Err, `expect` panics); the order test makes the higher-rowid row the older one. Reviewer rerun: cargo health 8 passed; vitest 15 passed.
4. `created_at DESC`: accepted (all stamps are `Utc::now().to_rfc3339()`, which sort correctly as text).
5. Row 1 "Could not be read" on a failed read: accepted. Removing the extra failure row: accepted (keeps exactly five rows).
6. Nullable `savedAt`/`revision`: every reader handles null (popover shows "Unknown"; revision is not displayed; the browser stub and native.test.ts still return a string).
7. For MY55 (not blocking here): when `check` is not "ok", rows 1, 3 and 4 should say "Could not be read" (today a damaged file shows "Unknown", "None yet" and "Out of date", and "None yet" reads as if no safety copy exists). Add a test for row 1 on a failed read and for a null savedAt while there.
8. Note: `src/native/health.ts` is not in T422's registered paths (it is T390's, now done); the change is the minimum needed, accepted.
Status stays CLAIMED.
