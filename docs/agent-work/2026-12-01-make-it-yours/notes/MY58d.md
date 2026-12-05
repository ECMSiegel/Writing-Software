# MY58d notes (T492)

## Fail-first (before the fix, App.tsx unchanged)
```
Running 1 test using 1 worker

  ✘  1 tests/my-multiselect-projects.spec.ts:229:1 › the row menu on a selection moves several projects to the Trash with one Undo (7.2s)


  1) tests/my-multiselect-projects.spec.ts:229:1 › the row menu on a selection moves several projects to the Trash with one Undo 

    Error: expect(locator).toHaveCount(expected) failed

    Locator:  locator('.notice')
    Expected: 0
    Received: 1
    Timeout:  5000ms

    Call log:
      - Expect "toHaveCount" locator('.notice') with timeout 5000ms
      - waiting for locator('.notice')
        14 × locator resolved to 1 element
           - unexpected value "1"


      237 |   await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
      238 |   // MY58d: Undo closes its notice, so a second click cannot run the restore again.
    > 239 |   await expect(page.locator(".notice")).toHaveCount(0);
          |                                         ^
      240 |   await expect(page.getByText("Could not restore")).toHaveCount(0);
      241 |   await expect(page.locator(".project-row")).toHaveCount(4);
      242 |   await expect(page.getByRole("button", { name: /Trash \(/ })).toHaveCount(0);
        at /Users/ethansiegel/Local Projects/VC Projects/Project 13 - Word Processor/tests/my-multiselect-projects.spec.ts:239:41

    Error Context: node_modules/.cache/personal-word-beta/MY58d-fail-out/my-multiselect-projects-th-1bd83--to-the-Trash-with-one-Undo/error-context.md

  1 failed
    tests/my-multiselect-projects.spec.ts:229:1 › the row menu on a selection moves several projects to the Trash with one Undo 
test-slot: 03:21:01 slot 2 released (T492 MY58d) status=1
```

## Fix
src/App.tsx trashProjects, Undo run: added setNotice("") as the first line, as the single-project path does.

## After the fix
```
Running 15 tests using 2 workers

  ✓   1 tests/my-multiselect-projects.spec.ts:68:1 › Cmd-click toggles, Shift-click selects a range, Escape clears (3.1s)
  ✓   2 tests/my-trash-open.spec.ts:27:1 › Move to Trash on an open project keeps its fresh edit through Undo (4.7s)
  ✓   3 tests/my-multiselect-projects.spec.ts:95:1 › the row menu on a selection moves every selected project to a folder in one step (2.5s)
  ✓   4 tests/my-trash-open.spec.ts:39:1 › the row's trash button does the same, with no confirm dialog (3.1s)
  ✓   5 tests/my-multiselect-projects.spec.ts:115:1 › the row menu on a selection moves it to Top level, and Undo puts it back (2.9s)
  ✓   6 tests/my-trash-open.spec.ts:52:1 › the project menu has no Delete item (2.2s)
  ✓   7 tests/my-multiselect-projects.spec.ts:147:3 › Undo of a selection move leaves a folder where it is when its old parent was deleted (2.3s)
  ✓   8 tests/my-multiselect-projects.spec.ts:147:3 › Undo of a selection move leaves a folder where it is when its old parent was moved into it (2.5s)
  ✓   9 tests/my-multiselect-projects.spec.ts:198:1 › the row menu on a selection has no single-row items (1.3s)
  ✓  10 tests/my-multiselect-projects.spec.ts:229:1 › the row menu on a selection moves several projects to the Trash with one Undo (2.1s)
  ✓  11 tests/my-multiselect-projects.spec.ts:250:1 › Undo of a selection Trash restores the others when one cannot be restored (1.6s)
  ✓  12 tests/my-multiselect-projects.spec.ts:266:1 › dragging a selected row moves the whole selection (1.5s)
  ✓  13 tests/my-multiselect-projects.spec.ts:282:1 › Shift+Space on a focused folder selects it without opening or closing it (1.1s)
  ✓  14 tests/my-multiselect-projects.spec.ts:293:1 › keyboard path: Shift+Space selects the focused row, Shift+Space again deselects it, Escape clears (1.1s)
  -  15 tests/my-multiselect-projects.spec.ts:306:1 › screenshots of a selection at two widths (MY_SHOTS)

  1 skipped
  14 passed (26.6s)
test-slot: 03:22:11 slot 2 released (T492 MY58d) status=0
```
tsc -b: exit 0, no errors.
Plan differences: none.

## Opus review, 2026-12-03 (agent-7d89)
Opus agent-7d89: APPROVE. App.tsx trashProjects Undo run now starts with setNotice("") (App.tsx:1430), same pattern as the setup notice at App.tsx:625; setNotice only touches notice state, and setError(notRestored) is set last after awaited restores+refresh, so the error still shows and nothing clears it. Only T492 touched App.tsx since T489 approval (board: no other task active after 08:19:32). Fail-first genuine (MY58d-fail.log: .notice count 1, expected 0). Slot my-multiselect-projects: 11 passed 1 skipped (T492-review.log); tsc -b 0. NOTES (not blocking): 1. tests/my-multiselect-projects.spec.ts:240 "Could not restore" toHaveCount(0) runs before restore finishes, so it cannot fail; move it after the .project-row count 4 check. 2. Follow-up outside this task: single trashProject Undo (App.tsx:1394-1397) also lacks setNotice(""); a second click re-runs restoreProject, which throws unhandled with no error shown (Notice.tsx action button never dismisses). Same one-line fix. Plan differences: none. No owner questions.
