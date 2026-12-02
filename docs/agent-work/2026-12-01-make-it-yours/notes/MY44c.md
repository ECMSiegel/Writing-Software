# MY44c notes -- saving (agent-a561, Claude Code (Haiku))

## Defect: passage restore overwritten while saving (docs/limitations.md, line 80)

Result: no change to src/save-queue.ts or src/save-queue.test.ts. The queue is not the cause.

Checked:
- src/save-queue.ts `flush()` (lines 214-226): while a drain runs it awaits it, then re-drains if `pending` is set. A newer edit is never dropped.
- src/save-queue.ts `drain()`: loops while `pending`, sends the newest project, keeps the journal until the newest revision is on disk.
- src/App.tsx `restoreEntry` (around lines 1628-1674): it calls `mutate(...)` with the restored entry, then `await queue.flush()`, and only then `setEditorEpoch((n) => n + 1)` remounts the editors (line 1865 keys the editor by `entry.id + ":" + editorEpoch`). During that await the old editor is still mounted, so typing into it writes its stale text for that entry on top of the restore. The queue then saves that edit faithfully.

Fix belongs in App.tsx (App chain holder): remount the editor (bump `editorEpoch`, or block editor input) before awaiting `queue.flush()`, not after. Not edited here: App.tsx is not registered to this task.

Tests: `npx vitest run src/save-queue.test.ts` -> 1 file passed, 27 tests passed (run before any edit; no edit made).
No fail-first test written: a queue-side test would only show that the queue saves later edits, which it already does (see "does not overlap slow persistence and drains the newest queued edit" and "keeps journaled entries until the newest revision is on disk").
