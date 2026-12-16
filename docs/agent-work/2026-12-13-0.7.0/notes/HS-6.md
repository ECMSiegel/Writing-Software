# HS-6 notes (w1d-sonnet-q) -- CLAIMED

## What changed
- `src/App.tsx`: `showVersions(automatic = false, keepPreview = false)`; `setPreview(null)` only when `keepPreview` is false.
- `src/app/historyProps.ts` (added to the task with `files add`): `showVersions` type widened to `(automatic?, keepPreview?)`.
- `src/history/HistoryPanel.tsx`: heading, tabs and tab help in one `<div className="versions-top stack gap-4">`; `onShow` takes `keepPreview`; both tab buttons call `onShow(x, true)`. Sidebar button / goToDestination unchanged (no flag, close the version as before).
- `src/styles.css`: new `.versions-top { position: sticky; top: 0; z-index: 1; background: var(--surface) }` (no margin or padding).
- `src/history/history.css`: `.time-slider-preview { max-block-size: 24vh }` (keeps its own overflow: auto). Chosen by measuring: 40vh and 30vh both left Restore this 6 px under the panel's bottom edge at 850 x 600 (panel 465 px tall; top group 124 px; slider block to Restore = rest); 24vh (144 px preview at 600 high) fits with room; at 1440 x 900 the preview is 216 px and the block ends at y=554 of 900. 1240 x 840 sits between (same cap rule).
- `tests/p07-hs-recovery.spec.ts` (new): (a) 60 paragraphs/3 saves, End, Home, End, Home at 1440x900 and 850x600: panel scrollTop 0, heading offset unchanged, Restore this and the date both inside the panel and the window, same state both times; (a2) 20 snapshots, one open, list scrolled to end: heading and tabs in view and unmoved, the open version's bar text unchanged, Restore this version visible; (b) open snapshot stays open through Recovery history and back; plus 3 picture cases.
- `tests/my-history.spec.ts`, `tests/fp-quiet-scroll.spec.ts`: not edited, passed unchanged.

## Fail-first (untouched product tree), `HS-6-logs/failfirst2.log`
4 failed: (a) at 1440x900 and 850x600 "Restore this is inside the panel after End"; (a2) "heading in view" (the list scrolls the heading away); (b) `.version-pages` not visible after the tab click (the version closes). (First attempt, failfirst.log, failed for my own test faults -- snapshot creation and narrow-window sidebar -- and was fixed before the real fail-first.)

## After
- p07-hs-recovery alone: 4 passed (run4.log, before pictures cases added).
- Acceptance E2E (`accept.log`): tests/p07-hs-recovery, p07-hs-panel, my-history, fp-version-pages, fp-quiet-scroll, layout-invariants, housekeeping: 89 passed, 6 skipped (the six layout-invariants T8 screenshot cases = BASELINE's 6 for that file), 0 failed.
- TSC (`npx tsc -b`): no output. Test-file tsc (Decision 35): exit 0.
- `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/fileSize.test.ts`: 5 files, 38 passed (BUDGET, GUARDS, RATCHET). No budget file edited.

## Specs found
None beyond the card's list. `src/app/historyProps.ts` was added to the card (card's step 2 says so).

## Cause check for HS-n (title y), repaired 2026-12-16
Measured with `HS-6 measure` in tests/p07-hs-recovery.spec.ts (heading top minus panel top, `HS-6-logs/repair1.log`):
- 2560 x 1415: Recovery history after End 11 px, Fragment library 11 px, Research 11 px.
- 850 x 600: Recovery history after End 11 px, Fragment library 11 px, Research 11 px.
All three panels put the heading at the same offset at both sizes, and it does not change when the slider moves, so the heading is not displaced by scroll and the stop-and-ask does not apply. (The reviewer's "about 6 px at 850 against 20 at 2560" is the picture's own scale and the narrow panel's top edge, not an offset difference: the measured offset is 11 px at both.)

## Pictures (SHOTS), repaired; in `node_modules/.cache/personal-word-beta/v7/HS-6-rep1/` (each case's folder)
Note on the card's wording ("slider to the oldest state with End", Decision 9): in the code End = the newest state, Home = the oldest. The oldest state is the empty new project (preview shows only "Opening"), so the Recovery pictures use End (newest, 60 paragraphs, shows the 24vh cap with text); the (a) cases also keep Home pictures `hs6-recovery-<size>-{End,Home}.png`.
- `hs6-recovery-end-{2560x1415,1240x840,850x600}-{light,dark}.png`: start: 60 paragraphs, three saves, Recovery history open; action: slider Home then End. Question: are the date and "Restore this" on screen together, which saved state will it restore, and is the heading where it was?
- `hs6-snapshots-scrolled-{2560x1415,1240x840,850x600}-{light,dark}.png`: start: 20 snapshots "Keep 01".."Keep 20", Snapshots tab, the first row (Keep 20, newest) opened in the main pane; action: `.versions` scrolled to the end of its list. Question: is the heading and tab row still on top (no list row above it in the panel's padding), and which version will "Restore this version" restore (the open one, named in the main pane's bar)?
Correction (repair 2, w1d-opus-v): this repair-1 line said the 850 x 600 picture had "no row above the heading". That was true but beside the point: the defect was BELOW the tab help. In the stack gap (16 px) between "Milestones you chose to keep." and the list, a half-scrolled row showed through (at 2560 x 1415, the date of Keep 19 with its title cut off, read as part of the help). Repair 2 below fixes it. Known: in these pictures the sidebar overlay is flown out over the left of the page (the test used the tucked-sidebar helper), so the pictures judge the panel, not the page.
The old `hs6-snapshots-<size>.png` (empty Snapshots tab) case is removed.

## Mac-only check
Not run on the built app. Real Mac: open Recovery history in a project of ~60 paragraphs with several saves, press End then Home on the slider: heading and tabs stay, Restore this and the date visible together.

## For the owner
Default taken: tab switch keeps the open version (no wrong-list issue seen in the (b) check).

## Repair: last lines of the checks (Decision 18; the plancheck command list was not printed by this tool run, so these are the card's checks run by hand)
TSC and units (`HS-6-logs/units.log`):
```
tsc -b exit 0

 Test Files  5 passed (5)
      Tests  38 passed (38)
   Start at  21:33:14
   Duration  1.36s (transform 75ms, setup 0ms, import 337ms, tests 932ms, environment 1ms)
```
Acceptance E2E (`HS-6-logs/accept2.log`, last lines):
```

  1 failed
    tests/layout-invariants.spec.ts:725:3 › research panel and citation card (T7) › T7: citation card text starts at one edge and the close icon ends at the matching edge 
  6 skipped
  93 passed (2.1m)
test-slot: 21:35:54 slot 2 released (HS-6 repair accept) status=1
```
The one failure, `tests/layout-invariants.spec.ts:725` "T7: citation card text starts at one edge and the close icon ends at the matching edge" (16 px difference), is the research citation card, which this card does not touch (no `src/research` file is on this task); it fails alone too (`t7.log`). The Research chain (RS-8/RS-9) holds those files: for the coordinator. Everything else: 93 passed, 6 skipped (BASELINE layout-invariants 6). p07-hs-recovery alone: 12 passed (`repair1.log`).

## Repair 2 (w1d-opus-v, 2026-12-16): rows showing in the gap under the tab help
Rejection item (w1d-rev-m, second review): with the Snapshots list scrolled, a half-scrolled row showed in the `.versions` stack gap between the sticky `.versions-top` (heading, tabs, help) and the list. Test plan sent to the reviewer (#5375), accepted by w1d-rev-n (#5379); cover rule approved by the coordinator (#5385). This repair does not touch `src/styles.css` or `src/App.tsx` (the coordinator dropped both from the task; the card's earlier edits to them stay as approved).

### What changed
- `src/history/history.css`: one new rule:
  `.versions-top::after { content: ""; position: absolute; inset: 100% 0 calc(var(--focus-offset) + 2px - var(--space-4)); background: var(--surface) }`.
  The sticky group carries its own surface down over the stack gap below it (`.versions` is `stack gap-4`, gap `--space-4` = 16 px). It is out of flow, so nothing moves at rest. It is hit-tested as `.versions-top`; a box-shadow or outline would paint the same, but clicks and `elementFromPoint` would still land on the hidden row. No margin, padding, gap or height declaration: `src/layoutBudget.json` is unchanged (history.css still counts 2).
  The cover stops 3 px short of the gap's end: `--focus-offset` (1 px) plus the ring's 2 px. The first version covered the whole gap. It hid the top of the keyboard focus ring on "Take snapshot", the control just under the gap: `.versions-top` has z-index 1, so the cover paints over that ring. I found this myself, not the reviewer; the check is below. The slider in Recovery history is not affected (its caption comes first).
- `tests/p07-hs-recovery.spec.ts`:
  - New helper `rowsInGap(page)`. After the list scrolls, it calls `elementFromPoint` every 1 px from the help line's bottom down the stack gap of `.versions` (`rowGap`) less the ring's reach (`--focus-offset` + 2), at an x 4 px inside a row's title. Every hit must be `.versions` or `.versions-top`, never a `.version-item`.
  - It is called in case (a2) at 1440 x 900, and in the "20 snapshots ... scrolled to its end" picture case at 2560 x 1415, 1240 x 840 and 850 x 600, after each light and dark picture.
  - Also in (a2), before scrolling, a ring check. Focus Recovery history, press Tab to reach Take snapshot, then call `elementFromPoint` on the top line of its focus ring (button top − outline-offset − outline-width + 0.5). It must not hit `.versions-top`.
  - No new test case: the checks sit inside existing cases, so the spec still has 12.
- How I read the rejection's band (told to the reviewer, accepted): taken literally ("from the help line's bottom to the top of the first row whose top is at or below it"), the band always holds part of a row under free scrolling. So the test walks the gap the rows showed through. The last 3 px are left for the focus ring, and that is where the list's edge now sits (13 px under the help line instead of 16).

### Fail-first
Gap check, before any cover rule (`HS-6-logs/failfirst3.log`):
```
    Error: no list row shows in the gap under the tab help
    +   "y=157 (help bottom 156.4, gap 16): row Keep 11Dec 15, 2026, 11:09 PM",
    ...  (every y from 157 to 172)
  2) tests/p07-hs-recovery.spec.ts:176:3 › HS-6 shots: 20 snapshots, one open, the list scrolled to its end, 2560 x 1415
    Error: no list row shows in the gap under the tab help (light)
    +   "y=157 (help bottom 156.4, gap 16): row Keep 19Dec 15, 2026, 11:09 PM",
  4 failed
    tests/p07-hs-recovery.spec.ts:104:1 › HS-6 (a2): with 20 snapshots, scrolling the list keeps the heading and tabs, and the open version keeps its name and date
    tests/p07-hs-recovery.spec.ts:176:3 › HS-6 shots: 20 snapshots, one open, the list scrolled to its end, 2560 x 1415
    tests/p07-hs-recovery.spec.ts:176:3 › HS-6 shots: 20 snapshots, one open, the list scrolled to its end, 1240 x 840
    tests/p07-hs-recovery.spec.ts:176:3 › HS-6 shots: 20 snapshots, one open, the list scrolled to its end, 850 x 600
test-slot: 23:09:38 slot 2 released (HS-6 rep3 failfirst) status=1
```
Ring check, with the first (full-gap) cover in place (`HS-6-logs/failfirst4-ring.log`):
```
    Error: the focus ring's top line is not under the stuck group
    Expected pattern: /^2px ring .*: clear$/
    Received string:  "2px ring at y=169.890625: under .versions-top"
  1 failed
    tests/p07-hs-recovery.spec.ts:104:1 › HS-6 (a2): with 20 snapshots, scrolling the list keeps the heading and tabs, and the open version keeps its name and date
test-slot: 23:23:33 slot 1 released (HS-6 rep3 ring failfirst) status=1
```
(A first try of that run, `Tab` from the Snapshots tab button, landed on Recovery history rather than Take snapshot. That was a fault in my test, fixed before the real fail-first.)

### Checks after the fix (Decision 18, `plancheck.py --checks HS-6`)
TSC: `npx tsc -b`, no output (exit 0).
BUDGET / GUARDS / RATCHET: `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/fileSize.test.ts`:
```
 Test Files  5 passed (5)
      Tests  38 passed (38)
   Start at  23:24:19
```
Test-file tsc (brief rule 35) on `tests/p07-hs-recovery.spec.ts`: no output, exit 0.
E2E, the card's exact command (`HS-6-logs/accept4.log`, last lines):
```
  6 skipped
  94 passed (6.3m)
test-slot: 23:33:51 slot 1 released (HS-6) status=0
```
The 6 skipped are the six layout-invariants T8 screenshot cases, BASELINE's 6 for that file; 0 failed. All 12 p07-hs-recovery cases passed. The T7 citation-card failure from accept2.log no longer occurs. An earlier full run with the full-gap cover also passed, 94 passed and 6 skipped (`accept3.log`), but the ring check did not exist then.

### Pictures retaken (`node_modules/.cache/personal-word-beta/v7/HS-6/`, the "scrolled to its end" case folders, from accept4)
Start: 20 snapshots, "Keep 01" to "Keep 20", on the Snapshots tab, with Keep 20 open in the main pane. Action: `.versions` scrolled to the end of its list. Question: is any part of a row visible between the help line and the list's edge, and which version will "Restore this version" restore?
- `hs6-snapshots-scrolled-2560x1415-light.png` and `-dark.png` (viewed: light from accept4, both from accept3): no row between the help line and the edge. Under the edge, only the blank lower padding and bottom rule of Keep 19 show, then Keep 18 whole. Restore this version restores Keep 20, which the main pane's bar names. Heading and tabs are in place.
- `hs6-snapshots-scrolled-1240x840-light.png` and `-dark.png` (viewed from accept3; accept4 differs only by the 3 px): no row between the help line and the edge. Under the edge, Keep 10 is cut through its title, and its date and rule show, the way any list is cut at its top edge. Restores Keep 20.
- `hs6-snapshots-scrolled-850x600-light.png` and `-dark.png` (viewed: dark from accept4, both from accept3). This is the narrow overlay panel; the tucked sidebar is flown out on the left because the test opens it. No row between the help line and the edge. Under the edge, Keep 05 is cut through its icon and title, and its date shows. The Restore this version button shows; Keep 20's name in the bar is under the overlay at this width.
The Recovery-history End pictures (`hs6-recovery-end-*`) were retaken by the same run. At rest the cover sits over the empty gap above the slider caption, so they are unchanged in kind (not re-viewed).

### What I did not check
- WebKit and the Mac app: not run. Mac-only check: open Snapshots & history with 20 or more snapshots and scroll the list slowly. Nothing should show between "Milestones you chose to keep." and the list; rows should disappear at one line about 13 px under the help. With the list at the top, Tab to "Take snapshot": its focus ring should be whole on all four sides.
- The cover in the Recovery history tab when its list is scrolled (same rule, same gap; not pictured).

### For the coordinator / reviewer
- At 1240 x 840 and 850 x 600 (pictures above), a row is cut through its title right at the cover's edge, and no line marks that edge: the cover is the panel's own surface. This meets "cover the gap" but not "a clear edge". If a visible edge is wanted, the simplest fix is a 1 px `--line` at the cover's bottom. That line would also show at rest between the help and Take snapshot (or the slider), which changes the accepted look, so I did not add it. Your call.
