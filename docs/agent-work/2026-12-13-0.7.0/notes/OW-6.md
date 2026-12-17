# OW-6 (T1050) -- Opening a damaged table never drops writing in a recovery journal

Agent: w2-opus-q (Opus). Status: CLAIMED, in review (browser preview only; not run in the Mac app; no Rust change).

## Progress
- [x] Joined, base copies saved (notes/approved/OW-6/, plus tests/ow-table-restore.spec.ts after `files add`), claimed, started.
- [x] Read: WORKER-BRIEF, notes/OW-5.md "Journal facts", notes/OW-2.md, T1048 review, storage.open, save-queue recover/journaled, App open, tableRepair.ts, store.rs commit.
- [x] tests/ow-table-journal.spec.ts + unit cases written and seen failing on the untouched src
- [x] Fix (save-queue.ts, storage.ts, App.tsx)
- [x] Checks (see "Check output")

## What changed
- `src/save-queue.ts`: `journaled`, `recover` and `SaveQueue.open` take an optional `tables` predicate (`Repairable`; absent for every existing caller, so they are unchanged). App passes it (`storage.repairable`) only while the stored copy is damaged. With it, a journal copy whose only fault is a table's grid that the repair can fix is let through unrepaired; any other fault, or a table the repair cannot fix, is `DamagedJournal` (kept, exportable) -- the old whole-project kind is validated too in that mode (it never was before), so it can no longer win unchecked beside a damaged stored copy. Nothing else in the journal rules changed: the comparison is still newer wins / same revision with other writing = `RecoveryConflict` / older or same writing = saved copy.
- `src/storage.ts`: `storage.repairable(p)` (true when `repairProjectTables` fixes it). `storage.open` now only reads. A stored copy refused only for a table's grid that the repair can fix comes back as stored, with `refusal` set; any other refusal is thrown as before. New `storage.settle(stored, winner, refusal, journal)`: null when the winner opens as it is; otherwise repairs the winner, keeps the untouched STORED copy as "Before repairing a table" (reusing one an earlier opening kept; OW-5's read-back rule unchanged), reads it back and compares, saves the repaired copy as winner revision + 1 with base = stored revision, and only then removes the journal (`discardJournal`). Any failure before the save finishes: `refusal` is thrown, nothing more written, journal kept. The snapshot/save code is OW-2's, moved.
- `src/App.tsx` (`open`, +21/-16, file 2343 -> 2348 lines): `queue.open(id, saved, !!damaged)` compares the journal with the stored copy first. A small `settle` helper runs `storage.settle`, then `queue.open(id, repaired)`, `enter(repaired, false)` and one notice. It is called for the copy that won (main path, only when the stored copy was damaged), and at the start of "Keep disk copy", "Keep journal copy" and "Discard and open"; when it returns false those buttons run exactly today's code. "Export journal first" / "Export journal" are untouched.
- `src/tableRepair.ts`: unchanged.
- Tests: new `tests/ow-table-journal.spec.ts` (13 cases); `src/save-queue.test.ts` +7 cases; `src/tableRepair.test.ts` OW-2's six storage.open cases rewritten for open + settle, +4 OW-6 cases; `tests/ow-table-restore.spec.ts` (Specs found) one line changed.

## What a writer sees now (stored copy with a ragged table, at revision 5 unless said)
| journal | before this card (measured, fail-first run) | now |
|---|---|---|
| none | repaired, saved 6, OW-2 notice | same (unchanged) |
| older (4) | repaired, saved 6, notice, journal removed | same: repaired, saved 6, OW-2 notice, journal removed |
| at the stored revision (5), other writing, complete table | opens the repaired copy, **journal removed with no word: words lost** (spec case "opened from the Projects page") | "Two copies of this project disagree ... both at revision 5"; nothing written (every key byte-equal) until a button is pressed; closing at the choice and reopening asks the same again |
| same, journal holding the ragged table | "The recovery journal for this project is damaged." | same "Two copies" choice. Export journal first: the journal as it was (its words, its 2+1-cell table, revision 5). Keep disk copy: saved copy repaired, saved 6, OW-2 notice, journal removed. Keep journal copy: its words, table repaired, saved 7, one notice "Recovered pending edits from the local journal. Repaired a table in ... “Before repairing a table”." |
| same, Keep journal copy with a complete table | (no choice was offered) | today's path: its words, saved 6, "Recovered pending edits from the local journal.", the stored original in Recovery history |
| one newer (6, the revision the repair used to take) | "Two copies disagree ... both at revision 6" | journal wins with no choice (as for any project): its words, saved 6, "Recovered pending edits from the local journal.", original in Recovery history |
| newer (7) | journal wins, OW-2 notice | journal wins; its section's table is complete so nothing is repaired: today's "Recovered pending edits" notice, original in Recovery history (ow-table-restore case updated) |
| stored 1, per-section journal at 2 whose entry holds the ragged table | "The recovery journal for this project is damaged." (Export only) | journal wins, repaired, saved 3, original kept as the snapshot, combined notice |
| stored 1, whole-project journal at 2 holding the ragged table | "Two copies disagree" | same as the row above |
| stored 1, whole-project journal at 2 with the ragged table AND another fault (blank section title) | journal wins unchecked; the repair refuses; red table line on every opening, no Export (a dead end) | "The recovery journal for this project is damaged."; nothing written; Export journal gives its raw text exactly; Discard and open repairs the saved copy (saved 2, OW-2 notice, snapshot) |
| snapshot fails (quota) | refused with today's table sentence, nothing changed | same; journal and saved copy byte-equal; no snapshot |
| Keep journal copy pressed and the snapshot fails | -- | today's red table line, the choice stays up (Export still there), every key byte-equal, no snapshot |
| save fails (quota) | refused, snapshot kept | same; journal and saved copy byte-equal; the kept snapshot is used again next time |
| healthy stored copy, any journal | today's | unchanged (pinned: newer per-section, same-revision whole-project, damaged per-section entry) |

Order of writes, each step (unit cases + spec): opening reads only; the dialog writes nothing; settle = snapshot -> read back -> compare -> save -> remove journal. A crash before the save leaves stored + journal as they were (next opening offers the same; the snapshot is reused). A crash after the save and before the journal goes: the saved copy is the winner's revision + 1, so the leftover journal is older and today's rule passes over it; if that leftover still holds the ragged table it is shown as today's damaged-journal choice (kept, exportable), never silently dropped (unit case).

## Fail-first output
Browser, Chromium, build of the tree before any src edit (slot 2, 16:39, log `v7/OW-6-logs/failfirst.log`):
```
  ✓   1 › a journal older than the stored revision: the stored copy is repaired as before and the journal goes (1.8s)
  ✘   2 › a journal at the stored revision with other writing asks first, ... Keep disk copy repairs the saved copy (6.4s)
  ✘   3 › Keep journal copy when the journal holds the damaged table: its words open repaired and saved, one notice (1.5m)
  ✘   4 › Keep journal copy when only the saved copy holds the damaged table: today's path, the original in Recovery history (1.5m)
  ✘   5 › a journal one newer than the stored revision wins with no choice, as for any project (7.4s)
  ✘   6 › a newer per-section journal that still holds the damaged table opens repaired (7.3s)
  ✘   7 › a newer whole-project journal that still holds the damaged table opens repaired (6.7s)
  ✘   8 › opened from the Projects page, a same-revision journal asks the same question (6.6s)
  ✓   9 › when the snapshot fails, ... left as they were (1.9s)
  ✓  10 › when the save fails, ... left as they were (1.5s)
  ✓  11 › a healthy project takes today's path with each kind of journal (2.4s)
  2: Expected substring: "Two copies of this project disagree."  Received: "The recovery journal for this project is damaged. ..."
  5: waiting for getByRole('textbox', { name: 'Writing editor' }) -- element(s) not found (the "both at revision 6" dialog)
  6, 7: getByRole('dialog') Expected: 0 Received: 1
  8: Expected substring: "both at revision 5" -- element(s) not found (the journal was removed and the repaired copy opened)
  7 failed
  4 passed (3.9m)
```
1, 9, 10, 11 pin behaviour that must not change.

Unit (`npm test -- src/save-queue.test.ts`, before the save-queue edit, `v7/OW-6-logs/unit-failfirst.log`):
```
     × is refused as damaged unless the table fault is tolerated (today's rule for every other caller) 8ms
     × compares with the stored revision: newer wins, same revision with other writing asks, older or the same writing gives the saved copy 1ms
     × the conflict hands over the journal as it was, ragged table and all 2ms
     × the queue opens the damaged saved copy with its journal without throwing and without writing 1ms
Error: Recovery journal is damaged: RangeError: Table is not valid: spans, widths or rows are out of range.
      Tests  4 failed | 36 passed (40)
```
Second round (after the advisor's review: a journal whose table the repair cannot fix must stay an exportable damaged journal; Discard and open and a failing button were untested). Two cases added, run on the tree as it then was (log `failfirst2.log`, slot 1, 16:57):
```
  ✘  1 › a newer journal whose damaged table sits beside another fault is kept as a damaged journal: Export gives it as it was, Discard and open repairs the saved copy (6.4s)
  ✓  2 › when keeping the journal copy fails at the snapshot, the choice stays up and nothing was written (1.6s)
    Expected substring: "The recovery journal for this project is damaged."
  1 failed
  1 passed (11.5s)
```
(2 pins the reordered buttons.) The unit case "a table fault the repair cannot fix ... is a damaged journal" was added with the predicate; with the earlier boolean it would have let `() => false` through.

The tableRepair.test.ts storage cases call the new `storage.settle`, which did not exist before (they cannot run on the base tree).

## Check output
All on the final code (2026-12-16, after the predicate change); logs in node_modules/.cache/personal-word-beta/v7/OW-6-logs/. `plancheck.py --checks OW-6` prints "unknown card OW-6" (board-only card, like OW-2/OW-5), so the commands follow Decision 10 and the launch message.
- TSC `npx tsc -b`: exit 0, no output.
- Test-file type check (the brief's line, plus `--types node` because the spec reads the downloaded file with node:fs) on tests/ow-table-journal.spec.ts and tests/ow-table-restore.spec.ts: exit 0, no output.
- UNIT `npm test -- src/tableRepair.test.ts src/model.test.ts src/storage.test.ts src/save-queue.test.ts src/projectArchive.test.ts src/editor/tables.test.ts src/editor/commentAnchors.test.ts src/import` (unit.log): ` Test Files  22 passed (22)` / `      Tests  631 passed (631)` (save-queue 41, tableRepair 25)
- GUARDS + BUDGET + RATCHET `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/layoutPrimitives.test.ts src/fileSize.test.ts` (guards.log): ` Test Files  5 passed (5)` / `      Tests  38 passed (38)` (App.tsx 2348 lines, budget 2394; no budget number touched)
- E2E Chromium (e2e-chromium-final.log): `scripts/test-slot.sh "OW-6" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/ow-table-journal.spec.ts tests/ow-table-open.spec.ts tests/ow-table-restore.spec.ts tests/p07-hs-recovery.spec.ts tests/st-storage.spec.ts tests/housekeeping.spec.ts tests/my-save-switch.spec.ts tests/writing.spec.ts tests/ap-switch.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/OW-6'`: `  52 passed (1.3m)` (none failed or skipped) / `test-slot: 17:07:31 slot 2 released (OW-6) status=0`. The 13 new cases all ran. ow-table-open/-restore cover reopening at launch (restoreTabs); ow-table-journal's library case covers opening from the Projects page; housekeeping covers the healthy same-revision choice; my-save-switch and ap-switch cover switching projects.
- WEBKIT (e2e-webkit-final.log): same command with `PW_BROWSER=webkit`, output `v7/OW-6-wk`, specs tests/browser-identity.spec.ts tests/ow-table-journal.spec.ts: `browser: webkit` / `  14 passed (23.8s)` / `test-slot: 17:08:32 slot 2 released (OW-6) status=0`
- CARGO not run: no src-tauri change. `git diff --check` on my files: clean.

## Specs found
- tests/ow-table-restore.spec.ts (registered with `files add`): the case "a recovery journal newer than the repair opens with its unsaved words, repaired table and all" expected OW-2's repair notice. Under the ruling its journal copy is healthy (the section's table is complete), so nothing is repaired and today's "Recovered pending edits from the local journal." is the true notice; that line is changed, and the case now also checks the stored original is first in Recovery history. Nothing else in the file changed.

## Mac app: inferred, not run
- The journal is the WebView's localStorage in both builds (`appStorage()`), so the comparison and the dialog are the same code. Inferred from code: on the Mac `storage.open` calls `load_project`, which since OW-2 tolerates a table-grid fault and writes nothing for such a load (no previous-session overwrite, no mirror pass; notes/OW-2.md). `settle` calls `create_snapshot` (which snapshots the STORED project, so the kept version is the stored original even when the journal won), `load_version`, then `save_changes` with base = stored revision and header revision = winner + 1; store.rs `commit` accepts any higher revision and checks only the sent entries. The order is checked with the invoke mock (unit), not in the app.
- Mac-only check (not run): 1. In a throwaway copy of a project, make one section's table ragged in `project.sqlite3`, and leave a recovery journal for it at the same revision with other words (in the WebView's localStorage, as the spec's `seedJournal` writes it). Open the project: the "Two copies ... both at revision N" choice appears and nothing on disk changed. 2. Keep journal copy: the journal's words open, one notice, saved; History > Snapshots holds "Before repairing a table" showing the stored table. 3. Quit and reopen: no choice, no notice.

## For the coordinator / owner
- Wording to confirm: when the journal's copy wins and is repaired, the one notice is today's "Recovered pending edits from the local journal." followed by OW-2's repair sentence.
- Not changed, on purpose ("healthy projects take exactly today's path"): a HEALTHY stored copy whose per-section journal entry holds a ragged table still gets today's "The recovery journal for this project is damaged." (Export / Discard and open; the journal is kept). And a healthy stored copy with an old whole-project journal holding a ragged table still lets that journal win unvalidated (today's `journaled` never validates that kind), so its save fails with the red table line, as before OW-2. Both are older than OW-2; a follow-up card could repair them the same way.
- When the snapshot or the save fails and the journal is newer, the project is refused (today's sentence) and the journal is kept, but there is no Export button on that path (as before OW-2); the journal is listed and kept, not lost.
- When a healthy journal copy wins beside a damaged stored copy (its section's table already complete), nothing is repaired and no "Before repairing a table" is kept: the stored original is only in Recovery history (the save's archive), as for any newer journal.
- When a repaired journal copy wins, the journal's own pre-repair table shape is not kept anywhere (its words are; the snapshot is the stored copy, which is all the Mac's create_snapshot can keep). "Export journal first" in the choice still gives it as it was.
- If the leftover journal after a crash (between save and removal) holds the ragged table, the next opening shows today's damaged-journal choice once.

## Document lines
- Recovery doc: "If a project with a damaged table also has unsaved writing in its recovery journal, the journal is compared with the saved copy first, exactly as for any project; whichever copy you keep is repaired, and the saved copy is kept in Snapshots & history as “Before repairing a table”." Not written (no docs path registered).

## OW-7 (T1052) -- The kept original of a damaged project matches the stored one
Agent: w2-opus-q. Status: CLAIMED, in review (browser preview only; no Rust change). Base copies: notes/approved/OW-7/ (tableRepair.ts and its test copied when they were added with `files add`).

**Causes (checked): two places cleaned the stored copy in place.** `validateProject` cleans in place: `sanitiseTextFormats` sets an unsafe `fontFamily`/`fontSize` on a textFormat mark to null, and an unsafe `documentSettings.screenFont` is deleted.
1. The one the reviewer named: `queue.open` -> `recover` -> `journaled` builds the journal copy from the saved copy's own entry objects and validates it in place. That object was App's `saved`, which is later handed to `settle` as the stored original.
2. Found after the first fix still failed (see below): `repairProjectTables(x)` changed `x`. Its `splice` keeps the unchanged JSON nodes (text nodes included) as the same objects in the repaired copy, and the final `validateProject` on the repaired copy cleaned them, so it reached back into `x`. It is called on the stored copy by `storage.open` (to decide `refusal`), and on `saved` by `settle` when the winner is the stored copy itself ("Discard and open"). It is also called on a restore's target (OW-5's `repairForRestore`).
Checked and safe: `storage.open` returns a clone taken before its own validation. `settle` validates only a clone. `screenFont` lives in the header, which comes from the journal, never from `saved`. The old whole-project journal is parsed fresh.

**Change.**
- `src/App.tsx` (`open`, +3/-2): when the stored copy is damaged, `queue.open` gets `structuredClone(saved)` (`disk`), and the "journal won" test compares with `disk`. Healthy projects pass `saved` itself, as before.
- `src/tableRepair.ts` (+2/-1): `repairProjectTables` walks a private `structuredClone` of the entries, so it never changes its input. Healthy projects never reach it: it returns null before this point.
- `tests/ow-table-restore.spec.ts`: the stale title is now "a recovery journal newer than the stored revision opens with its unsaved words and its own complete table" (body unchanged).

**Tests.**
- New spec case in `tests/ow-table-journal.spec.ts`: ragged table plus a `fontFamily: "a;b"` mark in the stored copy, and a journal one newer that changed no section. Expected: opens with one notice, saved at 7, the kept snapshot exactly equals the stored copy, and nothing saved holds "a;b".
- New unit case in `src/tableRepair.test.ts`: `repairProjectTables` and `repairForRestore` leave their input byte-equal.
- New unit case in `src/save-queue.test.ts`: it pins cause 1 (queue.open cleans the copy it is given; the original stays byte-equal). It passes before and after, because it shows the cause, not the fix.

**Fail first.**
Chromium, src before any edit (`v7/OW-6-logs/ow7-failfirst.log`):
```
  ✘  1 tests/ow-table-journal.spec.ts:329:1 › an unsafe font value beside the damaged table: the kept original is exactly the stored copy (3.5s)
    -                       "fontFamily": "a;b",
    +                       "fontFamily": null,
  1 failed
test-slot: 17:31:06 slot 1 released (OW-7) status=1
```
With only the App clone (`ow7-e2e.log`, 17:36), the same case still failed with the same diff (24 others passed). That run showed cause 2.

Unit, before the tableRepair edit (`ow7-unit-failfirst.log`):
```
     × an unsafe font value beside a ragged table is cleaned in the repaired copy only 26ms
AssertionError: expected '{"id":"1b0822e9-…' to be '{"id":"1b0822e9-…' // Object.is equality
      Tests  1 failed | 25 passed (26)
```
In the preview, the snapshot kept the cleaned copy (shown above). Inferred for the Mac, not run: there `create_snapshot` keeps the disk copy ("a;b"), so the read-back would not equal the cleaned `saved`, and `settle` would refuse on every opening (journal kept, nothing lost). Now both builds compare the untouched stored copy.

**Checks** (final code; logs in v7/OW-6-logs/ow7-*):
- TSC `npx tsc -b`: exit 0, no output. Spec type check (brief's line + `--types node`) on ow-table-journal and ow-table-restore: exit 0.
- UNIT (the OW-6 line, ow7-unit.log): ` Test Files  22 passed (22)` / `      Tests  633 passed (633)`
- GUARDS + BUDGET + RATCHET (ow7-guards.log): ` Test Files  5 passed (5)` / `      Tests  38 passed (38)` (App.tsx 2350 lines, budget 2394; no budget number touched)
- E2E Chromium (ow7-e2e-final.log): `scripts/test-slot.sh "OW-7" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/ow-table-journal.spec.ts tests/ow-table-open.spec.ts tests/ow-table-restore.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/OW-7'`: `  25 passed (50.8s)` (none failed or skipped; the new case is #25) / `test-slot: 18:04:17 slot 2 released (OW-7) status=0`
- WebKit not asked for this card; not run. CARGO not run (no Rust change).
