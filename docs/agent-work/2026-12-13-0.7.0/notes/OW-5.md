# OW-5 (T1048) -- Restoring the kept original of a repaired table repairs it again

Agent: w2-opus-m (Opus). Status: CLAIMED, in review (browser preview only; not run in the Mac app). Journal part (a) left open for a decision.

## Progress
- [x] Joined, base copies saved (notes/approved/OW-5/), claimed and started T1048.
- [x] Read: WORKER-BRIEF, notes/OW-2.md, T1045 review, src/tableRepair.ts, storage.open, App.tsx restoreVersion/restoreEntry/open, history panel (VersionPages, TimeSlider, RevisionComparison), revisionDiff createRestorePatch/applyRestorePatch, undo/stack.ts, save-queue recover/journaled.
- [x] tests/ow-table-restore.spec.ts written and run on the untouched tree (fail-first; the journal probes timed out there and were rerun, see "Journal facts")
- [x] Fix
- [x] Checks

## What the writer now sees
- Restore of "Before repairing a table" (Snapshots & history > Snapshots > Restore this version), or the same revision from Recovery history: the table comes back completed, it saves, and the one notice reads `Version restored. Your previous writing is kept in a safety snapshot. Repaired a table in “<section>” -- the earlier version is kept in Snapshots & history as “<the restored version's name>”.` No red line, no "RangeError".
- "Restore this section" or "Restore paragraph from snapshot" on that table: same, with the existing `Restored with a checked safety snapshot.` followed by the same repair sentence.
- A healthy restore: exactly today's notice, nothing new. A version with a table fault plus any other fault: exactly as today (the whole restore is applied and its save fails with today's red line; nothing is repaired).
- Opening a project whose kept snapshot never reads back the same: refused with today's sentence each time, and no further "Before repairing a table" is added after the first.

## What changed
- `src/tableRepair.ts`: `tableRepairNotice` takes the kept version's name (default "Before repairing a table", so OW-2's sentence is unchanged); new `repairForRestore(target, name)` = `repairProjectTables` (the one existing repair) with the version's own revision kept, plus the sentence; null for healthy or any other fault.
- `src/App.tsx` (+12/-4): `restoreVersion` repairs the target before the existing `apply`, after the existing checks; the safety-snapshot loop is untouched. `restoreEntry`: its `restored` becomes `restoredAsIs`, and the project it would leave is repaired only when `repairForRestore` found a table-only fault on `before`; the notice adds the sentence. `run`'s error text is unchanged (it serves every banner).
- `src/storage.ts` (`open`, +2): while looking for a kept "Before repairing a table" of the same original, one of the same revision that does not compare equal now refuses at once (today's refusal) instead of keeping another.
- `src/tableRepair.test.ts`: 3 new cases (repairForRestore x2, the desktop read-back case). `tests/ow-table-restore.spec.ts` (new, 7 cases).

## Undo after a restore (card says / code says)
- Card: "Cover ... Undo of the restore." Code: neither restore pushes an Undo step, before or after this card (`restoreVersion` calls `apply` directly; `restoreEntry` calls `mutate` with no undo option; `undoLast` then finds the revision moved on and clears). So Undo after a restore never brings the ragged table back and shows no error; the spec checks that (no error banner, no "RangeError", table still complete, saved). Measured with a throw-away probe (log `v7/OW-5-logs/probe-undo.log`), a *healthy* restore behaves the same way: in Chromium, click + Cmd+Z changes nothing (revision 8 -> 8 -> 8); in WebKit the click writes the table's measured column widths (`colwidth: [312]`, revision 8 -> 9) and Cmd+Z takes back only that (-> 10). That WebKit width write is older than this card and not touched.
- The way back is the safety snapshot "Before restoring ...", which the restore still takes exactly as before; the spec restores it and checks the sections come back exactly as they were, with today's notice only. No Undo step was invented. Told the coordinator.

## Journal facts (part a) -- browser preview only, not the Mac app
Measured with throw-away probes (a copy is kept as `node_modules/.cache/personal-word-beta/v7/OW-5-logs/ow-table-restore.probes.spec.ts.txt`; logs `probe2.log`, `probe3.log` there), stored project at revision 5 (rows 4 to 7, probe3.log; the last two rows at revision 1, probe2.log) with a ragged table (OW-2's open repairs it and saves revision 6), a per-section journal holding "Unsaved words." and a complete table. In the browser preview the journal is in localStorage. Inferred from code, not run: `appStorage()` returns `localStorage` in both builds, so the Mac app's journal is the WebView's localStorage and the save queue's `recover` treats it the same; the saved copy there is SQLite through Rust.

| journal revision | what happens now | words kept? |
|---|---|---|
| 4 (older than stored) | opens the repaired copy; journal removed | no -- same as for any healthy project (older journal is stale) |
| 5 (= stored, other writing) | opens the repaired copy, notice shown, **no choice**; journal removed at once | **no**. Inferred from code: before OW-2 the project refused to open and the journal stayed; for a healthy project at the same revision this is the "Two copies disagree" choice (`recover`). |
| 6 (= repaired) | "Two copies of this project disagree ... both at revision 6" | only if the writer picks "Keep journal copy" |
| 7 (newer) | journal wins, repaired table under it, saved as 7, notice | yes (pinned by the spec) |
| 2 (stored 1), journal entry still holding the ragged table | "The recovery journal for this project is damaged." | only by Export |
| 2 (stored 1), old whole-project journal holding the ragged table | "Two copies disagree"; "Keep journal copy" would bring the ragged table back and fail to save | -- |

Why: `storage.open` saves the repair as stored + 1 before the save queue reads the journal, and `recover` (save-queue.ts) compares the journal with that new revision, not the stored one. Fixing it means choosing how a journal at the stored revision, or at the repaired one, meets a repaired copy, in App's `open` and/or `save-queue.ts` (not registered). That is a product decision, so not chosen here. Options for the coordinator/owner:
1. Repair on opening only when the project has no recovery journal; with a journal, refuse as before OW-2 (journal kept, nothing opens). Smallest and safest; loses the good "newer journal" case.
2. Compare the journal with the stored revision: journal at stored revision with other writing -> today's "Two copies disagree" choice; journal above the stored revision -> journal wins (as before the repair). Needs App `open` plus save-queue.ts.
3. Repair a journal whose only fault is a table's grid the same way (save-queue `journaled`), so the damaged/legacy rows open too. Combine with 1 or 2.

## Fail-first output
Browser, Chromium, build of the tree before any src edit (15:41 build, slot 2, log `v7/OW-5-logs/failfirst.log`):
```
  ✘   1 restoring the kept original repairs its table again, says so, and keeps the safety snapshot (6.7s)
  ✘   2 restoring the same revision from Recovery history repairs it too (6.5s)
  ✘   3 restoring only the section repairs its table (7.1s)
  ✘   4 restoring the table paragraph from the snapshot repairs it (6.4s)
  ✘   6 when the kept snapshot never reads back the same, opening again adds no further snapshot (1.3s)
1, 2: Expected substring: "Version restored. Your previous writing is kept in a safety snapshot."
      Received string:    "Repaired a table in “Opening” -- ..." (the restore's own save failed, so its notice never came)
3, 4: locator('.error-banner') Expected: 0 Received: 1
      alert: "RangeError: Table is not valid: spans, widths or rows are out of range."  [Retry] [Dismiss error]
6:    Expected length: 1  Received length: 3   (one more "Before repairing a table" per opening)
```
(Test 5, the two-fault version, failed there only on a wrong assumption of mine -- the opening notice was still up; the spec now dismisses it first. The journal probes timed out waiting for an editor and were rewritten to read without waiting.)

Unit (`npm test -- src/tableRepair.test.ts`, before the storage.ts change):
```
     × OW-5 desktop: a kept snapshot that never reads back the same is not kept again on every opening 14ms
AssertionError: expected [ { id: 'snap-0', …(2) }, …(2) ] to have a length of 1 but got 3
      Tests  1 failed | 17 passed (18)
```

## Check output (final code, 2026-12-16; logs in node_modules/.cache/personal-word-beta/v7/OW-5-logs/)
`plancheck.py --checks OW-5` does not know the card (board-only, like OW-2), so the commands follow Decision 10 and the launch message.
- TSC `npx tsc -b`: exit 0, no output.
- Test-file type check (brief's line) on tests/ow-table-restore.spec.ts: exit 0, no output.
- UNIT (OW-2's line; rerun after the comment case was added: `Tests  620 passed (620)`, tableRepair 21/21) `npm test -- src/tableRepair.test.ts src/model.test.ts src/storage.test.ts src/save-queue.test.ts src/projectArchive.test.ts src/editor/tables.test.ts src/editor/commentAnchors.test.ts src/import`:
  ` Test Files  22 passed (22)` / `      Tests  619 passed (619)` (tableRepair.test.ts alone `Tests  20 passed (20)`)
- GUARDS + BUDGET + RATCHET `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/layoutPrimitives.test.ts src/fileSize.test.ts`: ` Test Files  5 passed (5)` / `      Tests  38 passed (38)` (App.tsx 2343 lines, budget 2394; no budget number touched)
- E2E Chromium, `scripts/test-slot.sh "OW-5" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/ow-table-restore.spec.ts tests/ow-table-open.spec.ts tests/p07-hs-recovery.spec.ts tests/st-storage.spec.ts tests/my-history.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/OW-5'`: `  27 passed (1.3m)` / `test-slot: 15:57:00 slot 2 released (OW-5) status=0` (none skipped or failed; e2e-chromium.log)
- After the Undo lines of the spec were changed (spec only, src unchanged), one slot (final.log):
  - WebKit `PW_BROWSER=webkit ... tests/ow-table-restore.spec.ts`: `  7 passed (18.5s)`
  - Chromium `... tests/ow-table-restore.spec.ts tests/ow-table-open.spec.ts`: `  11 passed (16.8s)` / `test-slot: 16:09:42 slot 2 released (OW-5) status=0`
- The first WebKit run (e2e-webkit.log) failed 1 of 7 on the old Undo line ("Expected: 3 Received: 5"): WebKit's own column-width write on click, measured above; the line now checks what the card asks (no ragged table, no error).
- Restore specs that press the restore buttons, Chromium, one slot (e2e-restore-specs.log): ow-table-restore, fp-version-pages, housekeeping, hs9-top-level-sections, my-defects-app, revisions, split-view, writing: `  78 passed (2.3m)` / `test-slot: 16:17:54 slot 1 released (OW-5) status=0`
- WebKit again on the final spec (pictures loop added; e2e-webkit-final.log): `  7 passed (54.5s)` / `test-slot: 16:21:44 slot 1 released (OW-5) status=0`
- CARGO not run: no src-tauri change. `git diff --check` on my files: clean.

## Cases that pass before and after (they pin today's behaviour)
- "a kept version with a table fault and another fault is restored as before" and "a recovery journal newer than the repair opens with its unsaved words": both describe what already happens; they guard that the fix changes nothing there.
- Unit "a healthy version or one with another fault is left to restore as before" (new helper, no before).
- Unit "a section or paragraph restore leaves every comment on its own words or detached" (asked by the advisor): passes; in both paths every comment of the restored section ends detached (the same as a healthy section restore, whose anchors are a revision behind), none lands on other words.

## Specs found
None edited. New: tests/ow-table-restore.spec.ts (7). Related specs run: ow-table-open, p07-hs-recovery, st-storage, my-history.

## Pictures (testInfo.outputPath, run folder node_modules/.cache/personal-word-beta/v7/OW-5)
- ow5-restored-notice-2560.png, -1240.png, -862.png, -850.png (folder ow-table-restore-restoring-725b8-.../): windows 2560 x 1415 / 1240 x 840 / 862 x 682 / 850 x 600; start: Blank project with a ragged table, opened (OW-2 repair), notice dismissed; action: History > Snapshots > "Before repairing a table" > Restore this version; question: is the one notice shown, plain, with "--", no red line, and the table complete? Looked at 2560 and 850: the notice wraps to four lines in its corner box at both sizes, nothing cut off or overlapping; the table shows North/South, East/(empty). At 850 the wrap puts "--" at the start of a line.

## Mac-only check (not run: no Mac app opened)
1. In a copy of a project whose table OW-2 repaired on opening: History > Snapshots > "Before repairing a table" > Restore this version. The notice says the version was restored and the table repaired; no red line; quit and reopen: no notice.
2. Same with "Restore this section" in the compare under it.

## Document lines
- Limitations/recovery doc: "Restoring a kept version whose table does not fit its grid repairs the table again; the kept version itself is not changed." Not written (no docs path registered).

## For the coordinator / owner
- Journal part (a) is open: see "Journal facts" -- a journal at the stored revision with other writing is now passed over and removed without a choice (words lost), and one at the repaired revision gets the "Two copies disagree" choice. Needs a decision (options 1 to 3 above); not chosen here.
- Wording to confirm: the restore notice is today's restore sentence followed by OW-2's repair sentence, naming the restored version (e.g. "Automatic recovery" for a Recovery history revision).
- Part (b): once one kept "Before repairing a table" of the stored revision does not read back the same, that project is refused (today's sentence) on every opening for good, and the writer cannot reach Snapshots to delete that snapshot, because the project never opens. Before OW-5 the same project was refused too, but each opening added a snapshot. If the stored project is hand-edited again without its revision moving, the old snapshot keeps it refused the same way.
