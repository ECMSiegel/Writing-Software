# ED-10b -- Probe: the browser preview's saved section order after delete, undo and redo
Task T755, worker b7-order (Opus), 2026-12-11. Status: CLAIMED (in review). Never VERIFIED: nothing ran in the Mac app.

## Verdict: (a) not real
The browser preview saves the right section order after a sidebar delete, its undo and its redo, and a reload shows the same list in the same order. ED-10's reading ("the saved project's order array was stale or empty") was a test artefact: its early runs read the saved project before the save of the previous step had landed (shown by its own logs, below).

## What changed
- New `tests/ed-order-probe.spec.ts` (a passing guard). No product file touched.
- Four cases through the real interface with the setup and delete of `tests/ed-redo.spec.ts` case (j), but with four sections (Opening, Bee, Cee, Dee): (a) delete, (b) delete + Cmd+Z, (c) delete + Cmd+Z + Shift+Cmd+Z, deleting the middle section Cee (not open), so a misordered save shows, not only a lost one; (d) the full cycle deleting Dee, the last section and the one open in the editor, as case (j) deletes its last, open section (the active section moves).
- After each step the spec waits until no save is outstanding (the recovery journal `folio.recovery.<id>` and every `folio.recovery-entry.<id>.*` key are gone: SaveQueue removes them only once the journal's revision is on disk), then reads every `folio.*` key for the project: the saved blob `folio.preview.project.<id>` (revision, `order`, section entries), the journal header, the journaled entry copies and `folio.preview.history.<id>`. It checks: sidebar titles = saved `order` read back as titles = expected list; saved section entries = the same set. At the end it reloads, reopens the project if the Projects page shows, checks the sidebar order, and that the saved `order` did not change on reopening.
- Each step also logs what the saved blob held the moment the sidebar changed (`[ED-10b] ... immediate`), which is what ED-10 read.

## Evidence (log `node_modules/.cache/personal-word-beta/v6/ED-10b-logs/run1.log`, case (c), same in all 9 runs)
```
start settled       saved rev 8  [Opening, Bee, Cee, Dee]  journal none  history [1]
delete immediate    saved rev 8  [Opening, Bee, Cee, Dee]     <- before the save: one step behind
after delete        saved rev 9  [Opening, Bee, Dee]       journal none  history [8, 1]
undo immediate      saved rev 9  [Opening, Bee, Dee]          <- one step behind
after undo          saved rev 10 [Opening, Bee, Cee, Dee]  journal none  history [9, 8, 1]
redo immediate      saved rev 10 [Opening, Bee, Cee, Dee]     <- one step behind
after redo          saved rev 11 [Opening, Bee, Dee]       journal none  history [10, 9, 8, 1]
reload              sidebar [Opening, Bee, Dee], saved order unchanged by reopening
```
Keys present after the delete (from the dumps, exact): `folio.lastProject`, `folio.preview.history.<id>`, `folio.preview.project.<id>`, `folio.preview.snapshots.<id>` (new with the delete: the safety snapshot), `folio.preview.trash`, `folio.workspace.sidebar`; before the delete the same without `snapshots`. `history` and `snapshots` hold whole older copies with their own `order`; no key other than `folio.preview.project.<id>` holds the live order. The journal header also carries `order`, and while a save is outstanding the newest state is there, not in the saved blob.

What ED-10 read wrong: the saved blob is written by SaveQueue 250 ms after the change (`src/save-queue.ts` `enqueue`, the `setTimeout(..., 250)`), so a read straight after the sidebar changes sees the previous revision's order ("stale"). "Empty" cannot be a saved state: `storage.save` (`src/storage.ts` line 119) runs `validateProject` on the project it is about to write, and `src/model.ts` (lines 387 to 392) refuses any project whose `order` does not hold every section exactly once; with three or four sections an empty `order` would throw, not be written. ED-10's own early logs show the reads were early, not the store wrong (the spec was later rewritten):
- `ED-10-logs/run2.log`: `expect.poll(... saved(page)).order.length).toBe(fullLength - 1)` got `Expected: 0, Received: 2`. So `fullLength` was 1: it was read at the start before the saves of the added sections Bee and Cee had landed (only Opening saved). The 2 it received after the delete is right (Opening, Bee).
- `ED-10-logs/run1.log`: after the undo, `order.length` was 3 but `afterDelete.length + 1` expected 4, so `afterDelete` (length 3) was read before the delete's save had landed. The 3 after the undo is right.
Both are the "immediate" reading the probe logs: one save behind.

Why the code is right (read): delete (`src/App.tsx` `remove`) flushes, snapshots, then one `mutate` that drops the entry from both `entries` and `order`; undo and redo (`src/undo/stack.ts` `restoreProject`) put back the whole stored project (`{ ...target, revision }`), `order` included; `SaveQueue.drain` sends every entry not identical to the last saved copy (a restored entry missing from the saved copy is sent), and `storage.save` rebuilds the blob from `header.entryIds` and writes `header.order` as it is.

## Fail-first (doctored scratch copy, shared files untouched)
Scratch copy of the current tree in `node_modules/.cache/personal-word-beta/v6/ED-10b-scratch/` (src, docs, index.html, package.json, tsconfig.json, vite.config.ts, src-tauri/icons). Only its `src/storage.ts` was doctored: `save` keeps the old saved order for ids it already had and appends new ids at the end (a stale-order bug). Built from the scratch folder into the slot's output folder, probe run (log `ED-10b-logs/failfirst.log`, build log `doctor-build.log`):
```
(a) delete: passed            (a delete keeps the right order under this doctor, as expected)
(b) delete+undo: failed       Error: after undo: saved order   - "Cee" in place 3 / + "Cee" at the end
(c) delete+undo+redo: failed  Error: after undo: saved order   (same)
2 failed, 1 passed
```
This run was before case (d) was added, and it failed at "after undo: saved order", so the reload checks were not themselves seen to fail; only the saved-order check was.
Shared `src/storage.ts`: `git diff --quiet 96481de -- src/storage.ts` true before and after. Note: slot 2's output folder (`node_modules/.cache/personal-word-beta/dist-2`) now holds the doctored build; every slot run builds first (Decision 10), so the next run replaces it.

## Wave 1 or older
Not applicable (not real). For the record, `git diff 96481de` is empty for `src/storage.ts`, `src/save-queue.ts`, `src/undo/stack.ts` and `src/organization/groups.ts`; `src/model.ts` changed only research-source validation; `src/App.tsx`'s Wave 1 diff (`git diff 96481de -- src/App.tsx | grep "^@@"`: hunks at old lines 35, 93, 336, 1706, 1732, 1752, 1971, 1986, 2220, 2428; the one at 336 is a CSL import state type) does not touch `mutate`/`undoProject` (about 396 to 480) or `remove`/`removeMany` (about 1018 to 1070); Wave 1 added `src/undo/undoKeys.ts` (new, untracked) and changed `src/app/useGlobalKeys.ts` and `src/actions/defs/edit.ts` (key routing and toolbar Redo only; the restore itself is `stack.ts`'s `restoreProject`, unchanged).

## Native saving (read only, nothing run)
Could not share a fault of this kind: `src-tauri/src/store.rs` `commit` (used by `save_changes`) deletes entries not in `header.entry_ids`, refuses the save if any listed entry is missing, and refuses it ("Section order is inconsistent; nothing was saved") unless `header.order` holds exactly the saved sections once each; the header, `order` included, is written in the same transaction. Wave 1 changed `store.rs` only by adding two tests. A misordered (but complete) `order` would be saved as sent, as in the preview, and the preview probe shows the app sends the right one.

## Check output
- TSC: `npx tsc -b` no errors.
- Probe alone (E2E, one worker, `--repeat-each 3`, slot 1): first three cases `ED-10b-logs/run1.log` `9 passed (40.5s)`; with case (d) added, `ED-10b-logs/run2.log` `12 passed (1.0m)`, status=0 (39 settled store dumps, all matching).
- GUARDS: 3 files, 33 tests passed.
- Chicago snapshot test: not run (Decision 20); no export code touched.

## Differences between card and code
- None in the product. ED-10's notes say the saved `order` was "stale/empty"; the code and the probe show it is right once the save has run (see above). `tests/ed-redo.spec.ts` case (j) as it stands (waits for the revision to rise, then 1.5 s) is sound and needs no change.

## Chicago output lines
None.

## Screenshot list
None (no visible change).

## Mac-only check
- Not needed for this finding: the browser preview's localStorage store is not the Mac app's SQLite store. Hand test for the app if wanted: in a test project with four sections, delete the third from the sidebar, Cmd+Z, Shift+Cmd+Z, quit and reopen: the sidebar shows the three remaining sections in their order; repeat stopping after Cmd+Z: all four in their order.

## Document lines
None.
