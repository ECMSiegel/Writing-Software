# ED-3c -- Escape with the sidebar unpinned hides the sidebar only; the next Escape closes the Find bar
Task T745, worker b6-ed10 (Sonnet), 2026-12-11. Status: CLAIMED (in review). Never VERIFIED.

## What changed
- `src/editor/FindBar.tsx`, bubble Escape listener only: one added line returns when the target is inside `.sidebar-shell.is-overlay .sidebar` (the unpinned sidebar's own panel). That panel's Escape handler hides it and moves focus to its edge button (outside `.sidebar`), so the next Escape reaches the bar's listener and closes it.
- Unchanged by construction: with rows picked the aside already calls `preventDefault` (bar listener steps aside, as before); with the sidebar pinned the shell has `is-pinned`, so the bar still closes on Escape from a sidebar row; the capture listener (editor / lost focus) is untouched.
- `src/components/ProjectSidebar.tsx`: registered (`files add`) but NOT edited; the fix fitted inside FindBar.tsx.
- `tests/my-find.spec.ts`: one new case "Escape with the sidebar unpinned hides the sidebar only and a second Escape closes the bar" (unpin, open the bar, Show sidebar, focus the Opening row with nothing picked, Escape: shell loses `is-revealed` and the bar stays; Escape again: bar gone). Focus uses `expect(...).toPass()` because the panel is inert for a moment while it reveals.

## Fail-first (untouched FindBar, `ED-3c-logs/failfirst2.log`)
```
  ✘  1 tests/my-find.spec.ts:337:1 › Escape with the sidebar unpinned hides the sidebar only and a second Escape closes the bar
    Error: expect(locator).toHaveCount(expected) failed   Expected: 1   Received: 0
    > 357 |   await expect(findBox(page)).toHaveCount(1);   (the line right after the first Escape)
  1 failed
```
(A first run, `failfirst.log`, failed in setup on a focus timing issue; fixed in the test before this run.)

## Check output
- TSC: no errors. GUARDS: 3 files, 33 tests passed.
- E2E `tests/my-find.spec.ts tests/sidebar-selection.spec.ts tests/ed-escape-picks.spec.ts` (`ED-3c-logs/accept.log`): 53 passed, none failed or skipped. (ED-3b's dialog case and ED-3/ED-15 cases are in those files.)
- Chicago snapshot: not run (no export code).

## Mac-only check
In the Mac app: unpin the sidebar (pin icon), Cmd+F in a section, move to the left edge so the sidebar shows, Tab or click to a row (nothing highlighted), press Escape: the sidebar slides away and the Find bar stays. Press Escape again: the bar closes. With the sidebar pinned, Escape from a row still closes the bar in one press; with two rows picked, Escape clears the picks first.

## Limitations lines
Remove the ED-3 "Left open" note (Escape in an unpinned sidebar also closing the bar) if it was copied to docs.

## Chicago output lines
None.
