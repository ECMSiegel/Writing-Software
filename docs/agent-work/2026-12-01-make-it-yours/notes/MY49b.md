# MY49b -- one damaged project must not hide the others (T477)

## What changed
- src-tauri/src/sources.rs: `folder_sources` now returns `{ projects: [...], skipped: [{projectId, title}] }`. New pure `gather()` skips any sibling whose database cannot be opened or whose row/sources are invalid; names it by title if readable, else folder id. A project whose folder is gone (set aside as `<id>.deleted`) is neither listed nor reported. Strictly read-only (read_only connections only). lib.rs untouched.
- src/native/sources.ts: `folderSourcesResult(ids)` (new), `readFolderSourcesResult` (accepts the old plain list too), `folderSources(ids)` kept (returns projects). Preview branch reports unreadable siblings as skipped.
- src/research/folderSources.ts: `skippedLine()`. FolderSources.tsx: separator " -- ", one `<p role="status">Could not read: ...</p>` line, no new CSS.

## Fail-first
Doctored `gather` (skip branch replaced by panic = old "whole list fails"), cargo run: 3 FAILED (corrupt db, missing db file, invalid sources), restored at once. Log: node_modules/.cache/personal-word-beta/t477-fail.log. (One failure in that run was my own test using revision 1 on re-save; fixed with revision 2.)

## Results
- cargo (slot1): `test result: ok. 152 passed; 0 failed; 2 ignored` (t477-pass.log)
- `npx vitest run src/research/folderSources.test.ts src/native`: 5 files, 47 passed
- `npx tsc -b`: clean

## Plan differences
- The command's return shape had to change from a list to an object (a list cannot carry an extra field and lib.rs is not mine); the wrapper reads both shapes.
- The old code had no separator at line 71 at all; added " -- ".

## Hand test (after T470 mounts the tab)
In a folder with 3 projects, damage one project's project.sqlite3 (copy of a test project, not real data): the tab lists the other two's sources and shows "Could not read: <title or id>". No browser run was possible now (tab not mounted).

## Opus review, 2026-12-02
Verdict: APPROVED (T477). No required changes.

Evidence (reviewer, fresh): cargo slot 1 full suite 152 passed, 0 failed, 2 ignored (log `node_modules/.cache/personal-word-beta/t477-review-cargo.log`); `npx vitest run src/research/folderSources.test.ts src/native` 47/47; `npx tsc -b` clean. Diff vs 61b1c1f touches only T477 paths; lib.rs hunks belong to another task (dock), registration of `sources::folder_sources` unchanged in both handler lists.

Rust, line by line:
- Read-only: siblings still open through `Store::read_only` (store.rs:168, `SQLITE_OPEN_READ_ONLY | NO_MUTEX`, no pragmas, no migration), the same handle as before T477 and as search/peek/trash. A read-only connection never checkpoints, never deletes or replays the WAL into the database, and `gather`/`title_of` run SELECTs only. Nothing is deleted. Residual (pre-existing, shared with search/peek, not saved writing): if a sibling has a leftover `-wal` but no `-shm`, SQLite may create the `-shm` index file beside it. Not this task's defect.
- Cannot abort or hang: no unwrap/expect/`?` in `gather`; open errors, missing row, bad JSON and non-list sources all become `skipped`. No busy_timeout on the read-only handle, so a locked sibling fails at once and is named (a transient "Could not read" rather than a wait). One-row `json_extract` per sibling, so size does not matter. Non-UUID id -> `dir` Err -> `read_only` Err -> skipped by id. Symlink loop / not a folder -> `is_dir` false -> treated as gone, silently. A sibling open in this app reads its last committed state (WAL readers are not blocked).
- Names: title from `$.title` if non-blank, else the folder id; error text is dropped. `<id>.deleted` folders: `root/<id>` no longer exists -> `Gone` -> neither listed nor reported. Current project still excluded by `siblingProjectIds` (folderSources.ts:31).
- Return shape: only caller is `src/native/sources.ts`; `readFolderSourcesResult` reads object, old list and null; `folderSources(ids)` kept for native.test.ts. No smoke or tests/ code calls the command.
- Fail-first: accepted. Doctored run failed corrupt-db and missing-db; the invalid-sources failure in that log (sources.rs:220) was the worker's own revision bug, but reasoned out the test fails under the old `?` collect. The set-aside test was not shown failing (doctored copy kept the `Gone` branch); reasoned: old code returned Err for a missing folder. Temp dirs only.
- Page: separator " -- " (rule met); status line is a plain `<p role="status">` like the existing error line; no new CSS, no caption under a control.

Plan differences ruled: return shape list -> {projects, skipped}: accepted (wrapper reads both). Separator added where none existed: accepted.

Notes (not blocking):
1. sources.rs:179-185 test helper `opened()` copies the command's open/Gone logic (sources.rs:44-49) instead of sharing it, so the command's own `Gone` branch is untested. A shared `fn open_one(store, id) -> Opened` would close that; optional.
2. sources.rs corrupt-db test checks only the main file's bytes; it does not assert no new files appear in the sibling folder. Optional.
3. folderSources.ts `skippedLine` joins every name with no cap; UUID fallbacks are 36 unbroken characters.

For T470's reviewer (tab mounted there): with three sibling projects in one folder and one damaged copy (test storage only), the tab lists the other two's sources, shows "Could not read: <title or id>" exactly once and only after loading, shows no line when nothing is skipped, uses " -- " between source and project title, and the line wraps without horizontal overflow at the narrowest sidebar width (a bare UUID is the worst case), light and dark.
