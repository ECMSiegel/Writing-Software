# MY58e (T493): single Trash Undo closes its notice; tighter multi-Undo check

## Fail-first (current code, before fix)
Run: tests/my-trash-open.spec.ts + tests/my-multiselect-projects.spec.ts, slot 2
```
✓ 2273 modules transformed.
✓ built in 18.09s
  ✓   2 tests/my-multiselect-projects.spec.ts:68:1 › Cmd-click toggles, Shift-click selects a range, Escape clears (2.3s)
  ✓   1 tests/my-trash-open.spec.ts:27:1 › Move to Trash on an open project keeps its fresh edit through Undo (3.9s)
  ✓   3 tests/my-multiselect-projects.spec.ts:95:1 › the row menu on a selection moves every selected project to a folder in one step (2.7s)
  ✓   4 tests/my-trash-open.spec.ts:39:1 › the row's trash button does the same, with no confirm dialog (3.0s)
  ✓   5 tests/my-multiselect-projects.spec.ts:115:1 › the row menu on a selection moves it to Top level, and Undo puts it back (2.7s)
  ✓   6 tests/my-trash-open.spec.ts:52:1 › the project menu has no Delete item (2.1s)
  ✓   7 tests/my-multiselect-projects.spec.ts:147:3 › Undo of a selection move leaves a folder where it is when its old parent was deleted (2.4s)
  ✓   9 tests/my-multiselect-projects.spec.ts:147:3 › Undo of a selection move leaves a folder where it is when its old parent was moved into it (2.8s)
  ✓  10 tests/my-multiselect-projects.spec.ts:198:1 › the row menu on a selection has no single-row items (1.4s)
  ✓  11 tests/my-multiselect-projects.spec.ts:229:1 › the row menu on a selection moves several projects to the Trash with one Undo (2.1s)
  ✘   8 tests/my-trash-open.spec.ts:61:1 › Undo of a single Trash closes its notice and brings the project back (7.4s)
  ✓  12 tests/my-multiselect-projects.spec.ts:250:1 › Undo of a selection Trash restores the others when one cannot be restored (1.8s)
  ✓  13 tests/my-multiselect-projects.spec.ts:266:1 › dragging a selected row moves the whole selection (1.5s)
  ✓  14 tests/my-multiselect-projects.spec.ts:282:1 › Shift+Space on a focused folder selects it without opening or closing it (1.1s)
  ✓  15 tests/my-multiselect-projects.spec.ts:293:1 › keyboard path: Shift+Space selects the focused row, Shift+Space again deselects it, Escape clears (971ms)
    Error: expect(locator).toHaveCount(expected) failed
    Expected: 0
    Received: 1
  1 failed
  14 passed (26.0s)
```

## Changes
- src/App.tsx trashProject Undo run: added setNotice("") as first line (matches trashProjects).
- tests/my-trash-open.spec.ts: new test 'Undo of a single Trash closes its notice and brings the project back'.
- tests/my-multiselect-projects.spec.ts ~line 240: 'Could not restore' check moved after the project-row count of 4.

## Passing run after fix
```
  1 skipped
  15 passed (26.1s)
```

## tsc
npx tsc -b exit 0

## Opus review, 2026-12-03
Opus agent-1392: APPROVE. 1. App.tsx trashProject Undo (App.tsx:1397) now starts with setNotice(""), same as trashProjects (1431) and line 625; setAsideOne (forgetResume, forgetLastProject, discardJournal, tab close) and the restoreProject+refreshLibrary Undo are unchanged, so the single path forgets the resume place and restores exactly as before. 2. Only T493 was active after T492 approval (08:24:21); App.tsx last written 08:26:16 UTC inside T493 window; no byte snapshot of the T492 version exists, so this rests on board timing plus the diff region. 3. Fail-first genuine: T493-fail.log, my-trash-open.spec.ts:69 .notice expected 0 received 1, status=1. 4. Moved check in my-multiselect-projects.spec.ts:241 now follows .project-row count 4 (240); setError(notRestored) is set in the same continuation as the post-refresh render, so a failed restore would now be caught. 5. Slot run my-trash-open: 4 passed, slot 2 released status=0 (T493-review.log); tsc -b 0. Plan differences: none. No owner questions.
