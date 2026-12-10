# ED-8 -- A redo list beside the undo list (T614, wk-ED-8)
Status: CLAIMED (unit tests only; nothing is wired to a key or button yet -- that is ED-9).

## What changed
Only `src/undo/stack.ts` and `src/undo/stack.test.ts`.
- New exports: `RedoEntry`, `canRedo(projectId?, revision?)`, `redoLast(ctx)`, `clearRedo()`. Every old export is unchanged.
- Private `restoreProject(ctx, target, onRestored?)` holds what `undoLast` did between "which editor text changed" and "tell the listeners". `undoLast` keeps its guard, its pop and the rewrite of the entry below (run through the `onRestored` callback so the order is exactly as before: mutate, rewrite, editor reset, listeners).
- `undoLast` pushes `{label, project: <ctx.project it was called with>, expect: restoredRevision, at}` on the redo list (max 20). `clearUndo()` (so also a refused undo) and `pushUndo()` call `clearRedo()`.
- `redoLast` refuses (and clears redo) when there is no project, the id differs, or the revision is not `expect`. Otherwise it restores the saved project, pops, sets the new top redo entry's `expect` to the new revision, and adds an undo entry straight to `entries` (no fold, no clearRedo), max 20.
- `canRedo(id, rev)` mirrors `canUndo`: `rev` omitted means "any revision".

## Fail-first (step 1, untouched stack.ts)
`npm test -- src/undo`: `Tests  10 failed | 13 passed (23)`. The 10 failures were the nine new "project redo (ED-8)" tests and the extended property test, all `TypeError: redoLast is not a function`. Log: `node_modules/.cache/personal-word-beta/v6/ED-8-logs/failfirst.log`.
After step 2 (refactor only, still no redo): the same `10 failed | 13 passed` -- the 13 old tests still pass (the old property test is replaced by the extended one, which is a superset: with no redo steps it is the same run).
After steps 3 to 5: `Tests  23 passed (23)`.
Extra proof the chain test bites: with the line that moves the next redo entry's `expect` removed, 3 tests fail (chain, twenty steps, property); put back, 23 pass.

## Acceptance
- TSC: `npx tsc -b` prints 3 errors, all in `src/app/useCitations.ts` (task T580 / wk-W0-3, in progress; a `NotePeek`/`notePeek` filename-case import clash). None in `src/undo`. Not mine; re-run later.
- UNIT `src/undo src/editor/undoSteps.test.ts src/editor/commentAnchors.test.ts`: 3 files, 50 tests passed.
- GUARDS: 3 files, 33 tests passed.
- No other file imports a name this card changed (`App.tsx`, `replaceInProject.tsx`, `history.tsx`, `actions/defs/undo.ts` use only old exports).

## Behaviour notes for ED-9 / the reviewer
- The redo entry keeps the whole `Project` as it stood before the undo (same memory cost as the undo list; both capped at 20).
- A redone step is its own undo step with `at: Date.now()`. A new undoable change with the same label inside 1 s of a redo and at the very next revision would fold into it (existing fold rule); a new change clears redo either way.
- Redo goes through `ctx.mutate(..., {restore: true})` like undo: no new save path.

## Mac-only check
- None needed for the stack itself (pure logic). When ED-9 wires the key: Shift+Cmd+Z after Cmd+Z of a Replace in the Mac app brings the replacement back (unknown whether AppKit's Redo menu item reaches the page).

## Document lines
- docs/user-guide.md: "Shift+Cmd+Z redoes a project change (Replace, delete, move) as long as nothing else has been changed since the undo." (belongs with ED-9 once wired.)
- docs/limitations.md: "Redo ends as soon as anything else changes, typing included."
