# MY41b -- split/merge follow-ups from the Opus review of T388 (agent-113c, Claude Code (Haiku))

## Item 1: refuse when the active section changed during the snapshot
- Change: `section.split` and `section.mergeNext` (src/actions/defs/splitMerge.ts) record `ctx.activeEntryId` before `await ctx.snapshot(...)` and, after it, refuse with a notice if it differs. Split then does nothing (no mutate); merge does nothing.
- Fail-first (before the fix), `npx vitest run src/organization/splitMerge.test.ts`:
```
 × section.split does nothing and says so when another section became active
 × section.mergeNext does nothing and says so when another section became active
 AssertionError: expected "vi.fn()" to not be called at all, but actually been called 1 times
```
- Tests: src/organization/splitMerge.test.ts, describe "split and merge actions refuse when the active section changed during the snapshot" (fake context driven through `getAction(...).run`).
- IMPORTANT, not fixed here: in the app, `ctx` is a snapshot object built by `appCtx()` in src/App.tsx (about line 2432: `activeEntryId: active,`). That value is frozen when the action starts, so after the await it still equals the starting value and the new check can never fire in the real app. The check is only live once the context gives a live read. Exact one-line change for the App.tsx holder (T452 or successor): in `appCtx`, replace `activeEntryId: active,` with `get activeEntryId() { return activeRef.current; },` (`activeRef` already exists at about line 542 and tracks `active`). Not applied: src/App.tsx is not registered to this task.

## Item 2: after a merge, fragments that point at the removed section point at the merged section
- Change: `mergeEntries` (src/organization/splitMerge.ts) now runs every entry through `repointRemembered`: `origin.sectionId` equal to the removed section becomes the kept (first) section, and its `origin.from`/`origin.to` are shifted by the first section's document size (same shift the comment anchors use, because the second section's text now sits after the first's). `uses` entries with the removed section id are re-pointed and de-duplicated (`uniqueUses`, shared with the merged section's own uses join).
- Assumption: `origin.from`/`to` are ProseMirror positions in the section they were removed from (same coordinate space as the section content). Not verified against the removal code, which is not in this task.
- Fail-first (before the fix): "after a merge, fragments that remember the removed section point at the merged section" failed with `expected '027861e7-...' to be 'ecafea5e-...'` (origin.sectionId still the removed id).
- The input project is not mutated (the existing immutability test and the new test's last assertion check this), so Undo still restores both sections exactly.
- `validateProject(merged)` passes in the new test.

## Item 3: cursor at the start of the new section (split) / at the join (merge): NOT DONE
- The action context (src/actions/context.ts) has only `select(entryId)`, which switches sections; it has no way to focus the editor or set a selection. The editor for the new section mounts after `select`, so the action cannot reach it.
- Exact addition needed (for the App.tsx / Writer.tsx holder, then the context):
  1. src/actions/context.ts, in `AppContext`: `placeCursor: (where: "start" | "join") => void;`
  2. src/App.tsx `appCtx()`: store a pending request in a ref, e.g. `pendingCursor.current = where`, and when the editor for the selected section mounts (the same place the epoch/key remount happens), apply `editor.commands.focus("start")` for "start" or put the selection at the join position (the first section's old end size) and focus, then clear `pendingCursor.current`.
  3. src/actions/defs/splitMerge.ts: after `ctx.select(nextId)` call `ctx.placeCursor("start")`; after `ctx.select(id)` in merge call `ctx.placeCursor("join")`.
- Not applied (out of scope per the task, and src/App.tsx is held by T452).

## Checks
- `npx tsc -b`: exit 0.
- `npx vitest run src/organization src/actions src/editor/commentAnchors.test.ts src/undo`: 14 files, 138 tests passed.
- Browser: see the run log below.
- Browser: `npx vite build --outDir dist-2` then `PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/my-split-merge.spec.ts --repeat-each 2`: 6 passed (3 cases x 2 repeats). Log: node_modules/.cache/personal-word-beta/MY41b-e2e.log. Ran in slot 2 with `scripts/test-slot.sh`.
- Note the browser spec passes even with the item 1 check: the spec never changes the active section during a split, so it does not exercise the new refusal. The refusal is covered by the unit test only.
