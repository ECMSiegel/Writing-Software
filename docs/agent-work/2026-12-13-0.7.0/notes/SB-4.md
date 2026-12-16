# SB-4 -- The cut list above the bottom rows: is the fade drawn, is a row half hidden, is there a cue (investigate)

Task: T988 | Worker: w1d-opus-u | State: CLAIMED. **As written (default S4): the fade is drawn, so no product code changed.**

## What changed
- `tests/sb-list-cut.spec.ts` (new) is the only file this card changes. `src/components/ProjectSidebar.tsx` and `src/components/scroll-fade.css` are untouched.
- New cases (4):
  - `1240 x 840: the cut list has its fade drawn and a row half hidden at the cut`
  - `862 x 682: the cut list has its fade drawn and a row half hidden at the cut`
  - `850 x 600: the cut list has its fade drawn and a row half hidden at the cut` (850 x 600 added because the SHOTS line names 862 x 682, Decision 8)
  - `1240 x 840 with Research open: the cut and the fade survive a tuck, a wider window and a second bring-back`
- Fixture: SB-3's seed (five sections, three fragments, six sources), with the Research group open in the sidebar.
- Card says / code says (Decision 9), my reading:
  - Step 1 asks for "1240 x 840 (docked, pinned)" and "Research open". With the Research *panel* open at 1240, WS-1 tucks the sidebar, so it is not docked.
  - So step 1 uses Research open as a sidebar group (its six sources listed), docked at 1240. At 862 and 850 the sidebar is tucked and is shown with its edge button.
  - Step 3, the return journey, uses the Research *panel* as the card says.

## Fail-first (the untouched tree)
Log: `node_modules/.cache/personal-word-beta/v7/SB-4-logs/failfirst2.log`. The first run, `failfirst.log`, also passed, but its row lookup caught the rail's marks (they carry `data-row-id` too), so it is not used; the spec now looks only at `button.entry-main` and `.group-title`.

Result: neither (b) nor (c) failed. (b) passes: the fade attribute is set and a mask is drawn. (c) passes: a row is half hidden at the cut. So the card is "as written".
```
SB-4 1240x840 at rest: {"scrollHeight":680,"clientHeight":585,"scrollTop":0,"fadeAttr":true,"mask":"linear-gradient(rgb(36, 36, 40) calc(100% - 16px), rgba(0, 0, 0, 0))","cutRow":{"id":"src-4","heading":false,"text":"4 -- River Mouths (2014)","shown":18,"height":32},"lastWhole":{"id":"src-3","heading":false},"gapToBottomRows":0}
  ✓  1 tests/sb-list-cut.spec.ts:120:3 › 1240 x 840: the cut list has its fade drawn and a row half hidden at the cut (2.1s)
SB-4 862x682 at rest: {"scrollHeight":680,"clientHeight":411,"scrollTop":0,"fadeAttr":true,"mask":"linear-gradient(rgb(36, 36, 40) calc(100% - 16px), rgba(0, 0, 0, 0))","cutRow":{"id":"bibliography","heading":false,"text":"Bibliography","shown":9,"height":32},"lastWhole":{"id":"research","heading":true},"gapToBottomRows":0}
  ✓  2 tests/sb-list-cut.spec.ts:120:3 › 862 x 682: the cut list has its fade drawn and a row half hidden at the cut (2.0s)
SB-4 return: before, docked at 1240: {"scrollHeight":680,"clientHeight":585,"scrollTop":45,"fadeAttr":true,...,"cutRow":{"id":"src-5","heading":false,"text":"5 -- Salt Marshes (2015)","shown":30,"height":32},"lastWhole":{"id":"src-4","heading":false},"gapToBottomRows":0}
SB-4 return: middle, 1600 x 900: {"scrollHeight":680,"clientHeight":645,"scrollTop":35,"fadeAttr":false,...,"cutRow":null,"lastWhole":{"id":"src-5","heading":false},"gapToBottomRows":0}
SB-4 return: after, brought back again at 1240: {"scrollHeight":680,"clientHeight":585,"scrollTop":45,"fadeAttr":true,...,"cutRow":{"id":"src-5","heading":false,"text":"5 -- Salt Marshes (2015)","shown":30,"height":32},"lastWhole":{"id":"src-4","heading":false},"gapToBottomRows":0}
  ✓  3 tests/sb-list-cut.spec.ts:146:1 › 1240 x 840 with Research open: the cut and the fade survive a tuck, a wider window and a second bring-back (1.9s)

  3 passed (8.6s)
```

## Findings: (a) to (e) and the return journey
- (a) The list is 680 px tall in a 585 px room at 1240 x 840, a 411 px room at 862 x 682 and a 329 px room at 850 x 600.
- (b) `data-scroll-bottom` is set and the computed `mask-image` is the 16 px bottom fade at every size. After a scroll it is the two-edge mask. `watchScrollFade` and the mask selector work.
- (c) A row crosses the cut at every size:
  - 1240: "4 -- River Mouths (2014)", 18 of its 32 px shown.
  - 862: "Bibliography", 9 of 32 px.
  - 850: "Kept three", 11 of 32 px.
- (d) There is a 0 px gap between the list's bottom and `.sidebar-bottom-groups` at every size.
- (e) At 862 x 682 the last whole thing is the Research heading with none of its rows: an orphan heading at the cut. Bibliography's 9 px all lie inside the 16 px fade. At 850 and 1240 the last whole thing is a row.
- Return journey (step 3, R6), starting at 1240 x 840:
  1. Research is opened from its heading; the sidebar tucks.
  2. Toggle sidebar (its shortcut, because the shown overlay covers the top bar's button) brings the sidebar back docked.
  3. The wheel scrolls the list 45 px; "5 -- Salt Marshes (2015)" is now the cut row.
  4. The window goes to 1600 x 900. The sidebar is docked with nothing cut; scrollTop drops to 35, the most the taller room allows.
  5. Back at 1240 x 840 the sidebar tucks again. Toggle sidebar (the top bar's button) brings it back.
  6. scrollTop is 45 again, the same row is cut, and the fade is drawn.

## Checks (Decision 18; `plancheck.py --checks SB-4`)
1. TSC, `npx tsc -b`:
```
tsc exit 0
```
2. BUDGET and GUARDS, `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`:
```
 Test Files  4 passed (4)
      Tests  36 passed (36)
   Start at  23:00:08
   Duration  1.00s (transform 100ms, setup 0ms, import 227ms, tests 933ms, environment 1ms)
```
3. Test-file tsc (brief rule), `npx tsc --noEmit --skipLibCheck ... tests/sb-list-cut.spec.ts`:
```
exit 0
```
4. E2E(tests/sb-list-cut.spec.ts), the exact command, output `v7/SB-4`. Log: `SB-4-logs/accept1.log`:
```
Running 4 tests using 1 worker
  ✓  1 tests/sb-list-cut.spec.ts:121:3 › 1240 x 840: the cut list has its fade drawn and a row half hidden at the cut (1.7s)
  ✓  2 tests/sb-list-cut.spec.ts:121:3 › 862 x 682: the cut list has its fade drawn and a row half hidden at the cut (1.8s)
SB-4 850x600 at rest: {"scrollHeight":680,"clientHeight":329,"scrollTop":0,"fadeAttr":true,"mask":"linear-gradient(rgb(36, 36, 40) calc(100% - 16px), rgba(0, 0, 0, 0))","cutRow":{"id":"d64619cc-bf1e-4239-aa68-52dc0814050f","heading":false,"text":"Kept three","shown":11,"height":32},"lastWhole":{"id":"b469a4f3-dfdd-4ef1-a55f-3d1094fdd0de","heading":false},"gapToBottomRows":0}
  ✓  3 tests/sb-list-cut.spec.ts:121:3 › 850 x 600: the cut list has its fade drawn and a row half hidden at the cut (1.8s)
  ✓  4 tests/sb-list-cut.spec.ts:147:1 › 1240 x 840 with Research open: the cut and the fade survive a tuck, a wider window and a second bring-back (1.8s)

  4 passed (9.7s)
test-slot: 23:05:18 slot 2 released (SB-4) status=0
```
New spec: 4 cases run, 4 new, none skipped.

5. E2E(tests/sidebar-context-menu.spec.ts tests/fp-quiet-scroll.spec.ts), output `v7/SB-4-2`. Log: `SB-4-logs/accept2.log`:
```
Running 45 tests using 2 workers
  -  36 tests/sidebar-context-menu.spec.ts:680:5 › screenshots light plain: menu on a section and a group heading; floating without dividers
  -  37 tests/sidebar-context-menu.spec.ts:680:5 › screenshots light color: menu on a section and a group heading; floating without dividers
  -  38 tests/sidebar-context-menu.spec.ts:680:5 › screenshots dark plain: menu on a section and a group heading; floating without dividers
  -  39 tests/sidebar-context-menu.spec.ts:680:5 › screenshots dark color: menu on a section and a group heading; floating without dividers
  4 skipped
  41 passed (1.2m)
test-slot: 23:07:05 slot 2 released (SB-4) status=0
```
Per file:
- fp-quiet-scroll: 13 passed (BASELINE 13/0/0).
- sidebar-context-menu: 28 passed and 4 skipped. The skipped four are exactly BASELINE's 4; there are more passes than BASELINE's 18 because MN-14 and MN-22 added cases.

## Pictures (SHOTS)
Folder: `node_modules/.cache/personal-word-beta/v7/SB-4/sb-list-cut-*/`.
- Files: `sb4-cut-{1240x840,862x682,850x600}-{light,dark}.png`.
- Start: SB-3's fixture with Research listed. At 1240 the sidebar is docked; at 862 and 850 it is tucked and shown with Show sidebar.
- Action: none; the list is at its top.
- Question: can you tell rows lie below the cut?

Looked at, and the answer for each:
- `1240x840-light`: **yes**. "4 -- River Mouths (2014)" is half shown and fading into the rule above Read manuscript.
- `862x682-dark`: **weakly**. The list ends on the Research heading, whose open chevron points down. Bibliography's 9 px sit wholly inside the fade and cannot be seen. The open chevron with no rows is the only cue.
- `850x600-light`: **weakly**. "Kept three" shows 11 px, all inside the 16 px fade: a faint smudge above the rule. "Kept two", above it, is whole.

## Mac-only check
- Built app, 862 x 682: show the tucked sidebar in a project with many sources. The list's bottom edge fades above Read manuscript, and the row at the cut is faded rather than sharply cut.

## For the owner
- The card's question gets "yes" at 1240 x 840, and only "weakly" at 862 x 682 and 850 x 600.
- There, the row at the cut lies almost wholly inside the 16 px fade, so the list can look as though it simply ends. At 862 it ends on an open Research heading with no rows.
- This is the written cue (WR-g; card default S4), so nothing was changed.
- A stronger cue would be a product choice, for example a deeper fade or showing a fixed part of a row. The card forbids changing a row's height or snapping the list.

## Document lines
- The sidebar's group list fades its cut edge in the docked sidebar as in the floating one; the fade is the cue that rows lie below.
