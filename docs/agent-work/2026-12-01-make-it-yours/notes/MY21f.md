# MY21f -- Save queue: an edit pending at a project switch (T479)

## The gap, in plain words (old code)
1. The queue had ONE `pending` slot plus single `saved`, `journaledState` and `dirty` values for whatever project was open.
2. App.open(B) runs `await queue.flush()`, then `await storage.load(B)`, then the synchronous `queue.open(B, saved)`.
3. An edit in A that lands after that flush but before `queue.open(B)` sits in `pending` (journal written, save timer running).
4. `queue.open(B)` swapped `saved` to B's copy. The late A edit was still pending, so a drain would send it with B's `baseRevision`; and B's first `enqueue` simply replaced `pending`, so A's edit never reached disk (it survived only in A's recovery journal).

## Change (src/save-queue.ts only; no App.tsx line needed)
open() cannot be made to await (it is synchronous and App relies on that), so instead all per-project state is per project:
- `pending` is a `Map<id, Project>` (was one slot).
- New `slots: Map<id, {journaled, saved, dirty}>` replaces the single `journaledState`, `saved`, `dirty`; `slot(id)` creates one on demand.
- `open()`: recover as before; if anything other than this project is pending, start `flush()` at once (errors stay pending/journalled and surface through status); then forget slots of other projects that have nothing to save and are not being written; then set this project's slot.
- `enqueue()`: same logic against the project's own slot. The old "different project: reset saved/dirty" lines are replaced by the slot being per project.
- `drain()`: takes one project at a time from `pending`, uses THAT project's `saved` for the delta and `baseRevision`, and cleans THAT project's journal keys. A project whose save fails goes back to pending and is skipped for the rest of this drain so it does not block others; after the loop the first error is thrown and status is "error". `inflight` records which project is being written so open() keeps its slot.
- `flush()`: only `this.pending` -> `this.pending.size`.
Same-project behaviour is unchanged (all original tests pass untouched).

## Tests
Seven new unit tests in src/save-queue.test.ts, group "project switch with an edit pending". Failing first (before the fix): 7 failed, 27 passed, saved in node_modules/.cache/personal-word-beta/T479-fail-first.txt. After: `npx vitest run src/save-queue.test.ts src/storage.test.ts src/model.test.ts` 160 passed.
Browser spec tests/my-save-switch.spec.ts reproduces R6 (an edit inserted into A while B's copy is read, then typing in B, reload): passes after the fix. NOT seen failing before the fix (the old code was not rebuilt; fail-first rests on the unit tests; the preview does not prove native behaviour).
Slot run (log node_modules/.cache/personal-word-beta/T479-run.log, out T479-out): my-save-switch (first try failed on my own spec line waiting for the editor after reload, fixed; second run 1 passed, T479-run2.log), writing, revisions, my-history, housekeeping: 13 passed, 0 failing other than that spec line.
`npx tsc -b`: clean.

## Plan differences / for the reviewer
- Spec said open() "drains first": it cannot await, so it starts the drain at once and App's own `queue.flush()` calls (which await `running`) wait for it.
- Slots are not kept for projects with nothing pending (so a later enqueue for an unopened project sends everything, as before).
- Native baseRevision error case remains inferred, not tested.

## Opus review, 2026-12-02 (agent-46cf): APPROVED, no required changes
- Diff read line by line. The original tests are untouched: the test diff only adds lines (0 removed). The restructure is justified. open() cannot await, and any design that starts A's save while B is open needs a separate `saved` per project. Without that, A's finished save would overwrite B's `saved` (the old `this.saved = p`), and B's next save would go out with A's revision as its base. A smaller change would not be safer.
- Single-project behaviour is unchanged, proved by a differential test: the old queue (61b1c1f) and the new one run side by side on the same random sequences. Coverage: edits, flushes, timers, slow writes, failed writes, a journal that throws, a leftover journal at open, reopening the same project after a flush, and enqueue without open (App create()). Results: 700 seeds (300 + 400), with identical persist calls (id, revision, baseRevision, entries), journal contents, flush results and status sequence. The only difference: a failed save now reports "error" twice in a row, at save-queue.ts:283 and :290. It is the same state and message, so the indicator shows the same thing. The differential can fail: a copy with the failed-save line doctored fails 72/300 and 60/400 seeds. Scratch files: node_modules/.cache/personal-word-beta/T479-review/ (diff.test.ts, diff2.test.ts, doctored*.test.ts).
- Native base revision (store.rs:517-518, read only; no Rust change): Rust refuses only a base NEWER than disk. Each project now sends its own last saved revision, or null after a failure, so the "older than this editor expected" error cannot come from another project's base.
- App callers (item 4): every read or snapshot path flushes first: open, goLibrary/saveAll, trashInOrder, snapshot, showVersions, restoreVersion, the deletes, and quit before quitBackup. flush() waits for the running drain and loops while any project is pending, so it covers all projects. Trash: flush comes before setAside (src/actions/trashOrder.ts:13). If A's save fails, the flush throws and the trash stops, so the new code opens no path that recreates a trashed folder (reasoned, not run natively).
- Runs: save-queue/storage/model 160 passed; tsc -b clean. Slot run: 50 passed across my-save-switch, writing, revisions, my-history, housekeeping, my-duplicate, my-duplicate-editor, split-view and my-multi-delete (log node_modules/.cache/personal-word-beta/T479-review.log). Probe R6, rerun: MID is on disk before the reload, there are no journals, and no recovery notice appears (it was missing and recovered from the journal on the old code). Log: T479-review/r6.log.

Notes (not required):
1. save-queue.ts:188-192: open(id) replaces the slot even when that same project is pending or in flight, while drain() keeps updating the slot it captured (:259, :270-276). The next save then uses the older disk revision as its base (probes P1/P3 in diff.test.ts). This is harmless natively (an older base only sends more entries) and unreachable through App.open, which flushes first and stops if the flush fails. Possible follow-up: in drain, after success, write to `this.slots.get(id) ?? slot`.
2. Two of the new tests check the project id but not the base revision ("still saves B…", the retry in "keeps A's edit…"). The other five check ids and base revisions.
3. tests/my-save-switch.spec.ts was never seen failing, and it does not assert that its hook fired. The evidence that it can fail is inferred from probe6.log (old code: Alpha's late edit was not on disk before the reload). The proof is the unit tests plus R6.
4. A new trade-off for the owner: if a project you just left keeps failing to save, every flush throws. The error shows in the project you are in. Switching projects (including reopening the failing one), closing tabs, deletes, snapshots and quit all stop until it saves; the edit stays in the journal. Before, that late edit was dropped from the queue and recovered from the journal on reopen. Line owed to docs/limitations.md.
