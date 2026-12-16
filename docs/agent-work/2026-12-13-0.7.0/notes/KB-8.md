# KB-8 -- Cmd-click and Shift-click follow the written rules (CLAIMED)
Worker w1-sonnet-c. Task T849.

## Progress
Done: reproduction, fix, new cases, all checks. Next: review. Files: src/components/ProjectLibrary.tsx (fix, done), tests/my-multiselect-projects.spec.ts (3 new cases, also removed the unused `Locator` import so the test-file tsc is clean), tests/my-multiselect-sidebar.spec.ts (1 new case).

## Reproduced or not (step 2)
- Projects page, Shift-click on a fresh page: REPRODUCED. Picked nothing and the row opened (`selected` was `[]`). Fixed.
- Projects page, Cmd-click another after that: passes once Shift-click picks (["Alpha","Charlie"]).
- Sidebar: plain Cmd-click opens beside; Shift-click picks a range; Cmd+Shift-click toggles one row: NOT REPRODUCED (existing cases "Cmd-click keeps opening beside instead of selecting", "Shift-click selects a range and Shift+Cmd-click toggles one row" already cover them and pass). Mac-only check for each: the hand check's Cmd-clicks were made by a computer-use tool; with a real keyboard on the Mac, Cmd-click a section opens it beside, Shift-click picks a range, Cmd+Shift-click toggles one.
- Step 4 (KB-n+): nothing changed. Document line, user guide "Several rows at once" (Manuscript): "A Shift-click range runs from the last row you clicked, or from the open section."

## What changed
`pickClick`: when Shift is held and there is no anchor, `selectItem(key)` (picks the row and makes it the anchor), returns true.

## New cases (titles)
- "Shift-click on a fresh page picks the row and does not open it; Cmd-click then adds another" (projects)
- "two picked projects stay picked when focus moves to a third, and the bulk menu still names two" (projects)
- "the bulk menu's count equals the picked rows after a folder collapses and after a search is cleared" (projects)
- "picked, open and focused rows each look different and none has a fill" (sidebar)

## Fail-first
Failing run (log KB-8-logs/failfirst.log), before the fix: `Expected ["Alpha"] / Received []` at my-multiselect-projects.spec.ts "Shift-click on a fresh page ...". The other new cases passed on the untouched tree (not reproduced).

## Numbers for step 6 (bulk menu count vs picked rows)
After collapsing the folder (by keyboard; a plain click on the chevron clears all picks, by the existing plain-click rule): picked rows 1, bulk menu 1. After searching and clearing the search: picked rows 0, menu 0 (a search clears the picks, as the existing sidebar case does too). Sidebar looks: picked rows have the tint colour, the open row the normal text colour, the focus row an outline; no row has a fill; all three signatures differ.

## Checks
- TSC `npx tsc -b`: only errors in src/editor/citationMark.test.ts (another task's file); none in mine. Test-file tsc on both specs: no output.
- E2E (slot, KB-8-logs/pass2.log): `30 passed (25.6s)`, `1 skipped` (the MY_SHOTS screenshots case, switch-only, as before). Includes tests/w9-open-beside.spec.ts. (An earlier run, pass.log, showed w9-open-beside "one open section..." failing while KB-9 was mid-work; it passes now.)
- GUARDS: Tests 33 passed (33).

## Document lines
As in step 4 above.
