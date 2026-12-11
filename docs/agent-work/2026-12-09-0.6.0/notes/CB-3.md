# CB-3 -- Closing the front tab makes one backup, not two (T596, b6-cb3)
Status: CLAIMED (Chromium preview only).

## What changed
- `src/app/overlays/BackupTimer.tsx`: a `closedAt` ref (project id to time). `close.current(id)` returns at once if that id closed under 5 s ago, else records the time. The render body does not add a config for a project closed under 5 s ago. The `[project?.id]` effect body deletes that id's entry, so a reopened project closed again is backed up again.
- New `tests/cb-backup-close.spec.ts`: two projects open (2 opening backups counted), close the front tab, wait 2 s, exactly one more event; second case: close, wait 6 s, reopen, close again -> one more event.

## Fail-first (untouched tree, log node_modules/.cache/personal-word-beta/v6/CB-3-logs/ff.log)
Reproduced: `Expected: 3  Received: 4` (two events for one close) in both cases. Both paths named by the card (tab observer and id cleanup) are the two sources; no third path seen.

## Checks
- E2E(cb-backup-close, my-backups, fp-set-aside), log `CB-3-logs/fix.log`: `9 passed`.
- UNIT(src/native/backup.test.ts): 14 passed.
- TSC: one error, not mine: `src/research/apa/fixtures.ts(79,22) TS6133`.

## Mac-only check
R7 B7 hand check: in the Mac app with a backup folder set, open two projects, close the front tab, count new dated folders for it in the backup folder: exactly one.

## Document lines
None.
