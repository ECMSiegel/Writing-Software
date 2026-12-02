# MY32c -- Back up open projects on quit (T437)

Owner answer (17), item 1: quitting also backs up each open project, skipping any backed up in the last hour; a failed backup never blocks quit.

## What was built
- `src/native/backup.ts`: `quitBackupDue` (which project is due), `settleWithin` (5 second limit), `backupOpenProjectsOnQuit` (runs the backups one project at a time; each failure is logged and skipped).
- `src/App.tsx`: the `folio:quit-requested` quit listener runs `queue.flush()`, then `quitBackup.current()`, then `finish_quit`. A failed flush still goes to the existing catch, so no backup runs and quit stays refused.
- Rules in the decision: no backup when the folder is empty. A project is backed up when it has no backup yet, or when its edit time is newer than its newest backup AND that backup is over one hour old. An unreadable edit time counts as changed.

## Differences from the brief (recorded, Decision 18)
- The timer (`BackupTimer.tsx`) does not check "changed since last backup"; it only checks "no backup in the last day". The quit rule adds the change check the brief asked for. Not changed in the timer.
- The failure back-off from `BackupTimer` is not shared with the quit path (it is a class instance inside BackupTimer.tsx, which is not registered to this task). A quit failure is logged to the console only. The task text asked for a notice on next launch; NOT done (it needs stored state and a new notice path).
- The window close button (`onCloseRequested` in App.tsx) is untouched. Cmd+Q and the app menu quit go through `folio:quit-requested` (src-tauri/src/lib.rs ExitRequested), which is the path edited.
- "Open projects" means the open tabs. For a tab that is not the active project, the edit time comes from the library list; if that is missing, the project counts as changed.
- Preview: the quit listener only exists in the desktop app (`if (!desktop) return`), so the browser preview cannot exercise the quit path. `tests/my-backups.spec.ts` has no quit case; the unit tests carry the decision.

## Fail-first
Before the implementation existed, `npx vitest run src/native/backup.test.ts` reported:
`Tests 4 failed | 6 passed (10)`, failing: "backs up a project only when it changed...", "gives up waiting after the time limit...", "a failed backup is caught and quit is not blocked", "does nothing when no backup folder is set" (`backupOpenProjectsOnQuit is not a function`).
After implementation: `Tests 10 passed (10)`.

## Checks
- `npx tsc -b`: no output (exit 0).
- `npx vitest run src/native src/undo`: 4 files, 48 tests passed.
- Playwright (one slot): see the result line in the task report.

## Hand test (owner, in a built app; not run by the agent)
1. Open Settings, Storage. Choose a backup folder (a new empty folder in a test location) and keep 10.
2. Open a project, type a sentence, wait for "Saved".
3. Press Cmd+Q. The app should close after a moment. Open the backup folder: a folder named "<project title> (<first 8 characters of id>)" holds a dated folder made just now.
4. Open the app again. Press Cmd+Q again without typing. No new dated folder should appear.
5. Type a sentence, quit within an hour of the last backup: no new backup (the one-hour rule). Quit after an hour with the edit made: a new backup appears.

## Playwright (slot 1, build via `npx vite build --outDir "$PW_OUTDIR"`, PLAYWRIGHT_PREVIEW=1)
`tests/my-backups.spec.ts tests/housekeeping.spec.ts tests/my-links.spec.ts`: `17 passed (30.7s)`, exit status 0. Log: node_modules/.cache/personal-word-beta/T437-slot.log

## Repair (after Opus rejection, 2026-12-02)
1. Stale edit times: the runner no longer takes `updatedAt` from the tabs or the `library` list. It reads fresh edit times with `storage.list()` inside the capped work (after the flush). A missing or unreadable time counts as changed. If that read fails, every project counts as changed. Tests: "a project with no edit time from storage counts as changed"; the decision test covers `updatedAt: undefined`.
2. Stop flag: no new backup starts once the 3 s cap has passed; a backup already running finishes (backup_now is a blocking native command). Test: "starts no new backup once the limit has passed" (A runs past the limit, B is never started).
3. Close-button path (`onCloseRequested`) now also runs `quitBackup.current()` after `queue.flush()`, with the same rule that a failed flush never reaches it.
4. Failure test rewritten: A's backup throws and B is still backed up (fails if the per-project try/catch is removed). Added: "resolves at the limit when a backup never settles".
5. `QUIT_BACKUP_LIMIT_MS` = 3000 (test asserts it). It fits the 8 s watchdog in src-tauri/src/quit.rs.

Cross-task edit (coordinator-authorised, approved split/merge follow-up): in `appCtx` in src/App.tsx, `activeEntryId: active` became `get activeEntryId() { return activeRef.current; }`. `activeRef.current = active` is assigned on every render (App.tsx about line 543), so the getter returns the current value. Checked with `npx vitest run src/actions src/organization`.

Fail-first (this repair): `npx vitest run src/native/backup.test.ts` against the old runner: `Tests 5 failed | 9 passed (14)`. The new tests failed on the old signature (`expected [] to deeply equal ['b']`, `expected true to be false` for the never-settling backup, `expected 5000 to be 3000`). After repair: `Tests 14 passed (14)`.

## Owner hand-test steps (built app, not run by the agent)
1. Choose a backup folder in Settings, Storage; keep 10. Open projects A and B. Edit A, switch to B, edit B, wait for "Saved", press Cmd+Q. Both projects get a new dated folder.
2. Reopen and quit at once with Cmd+Q. No new folders appear (one-hour rule).
3. Make an edit more than an hour after the last backup, then close with the red window button. A new dated folder appears.
4. Point the backup folder at a USB drive, remove the drive, then quit. The app still closes within about 3 seconds.

## Repair checks
- `npx tsc -b`: no output (no errors).
- `npx vitest run src/native src/undo src/actions src/organization`: 16 files, 152 passed.
- Slot 2 (vite build into PW_OUTDIR, PLAYWRIGHT_PREVIEW=1): my-backups, housekeeping, my-links, my-split-merge, my-undo: `36 passed (1.2m)`, status 0. Log: node_modules/.cache/personal-word-beta/T437-repair-slot.log
