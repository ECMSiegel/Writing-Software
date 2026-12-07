# FP25c -- A right-click menu near the top is not hidden under the tab strip

## What changed
- tests/fp-context-menu-top.spec.ts (new): 600 px window, light and dark; right-click a section at y=300 (menu fits neither below nor above, so it is pushed to the top); the first row's centre must be the topmost element there.
- src/components/ContextMenu.tsx placement effect: the top clamp is now `origin.top + MARGIN` (8 px below the top of the sidebar box) instead of 8 px from the window top; a menu taller than the room left below that top gets an inline max-height so it scrolls inside the window (reset on every placement).

## Finding (differs from the card's diagnosis)
The menu was not painted under the tab strip: it was CLIPPED at the strip's bottom edge (screenshot showed "Open" cut off at y=32). First attempt, raising `.sidebar-shell` to z-index 70 while a menu is open, made no difference (shell computed z=70, row still hit the tab button), so it was reverted; stacking/portal was the wrong lever.

## Fail-first (fp/FP25c-fail.log, untouched source)
```
✘ FP25c: in a 600 px window the first menu row is the topmost thing at its point (light)
✘ ... (dark)
    Error: something paints over the first row   Expected: false  Received: true
```

## Checks
- fp/FP25c-pass2.log: 51 passed, 1 failed (the 300 px window case, menu ran 24 px off the bottom with only the top clamp changed; fixed with the max-height line).
- fp/FP25c-pass3.log: fp-context-menu-top, sidebar-context-menu, popover-bounds, split-view: 52 passed.
- BUDGET `npm test -- src/layoutPrimitives.test.ts`: 3 passed. TSC `npx tsc -b`: clean.
- Screenshots: node_modules/.cache/personal-word-beta/fp/FP25c/*/menu-600-light.png and menu-600-dark.png (menu now starts at y=40, "Open" fully visible).

## Plan differences
- Plan says stacking or portal; code says clipping by the area below the tab strip, so a placement clamp fixed it (ContextMenu.tsx placement effect). No CSS change, no new spacing value (reuses MARGIN).

## Owner look
Shrink the window to about 600 px tall, right-click a manuscript section mid-sidebar: the menu starts just under the tab strip with "Open" fully visible.

## Opus review, 2026-12-07 (agent-834c) -- REJECTED, 1 required change
What works: the sidebar case. Fail-first fp/FP25c-fail.log is real; fp/FP25c-pass3.log has 52 passed; the worker's 600 px shots show "Open" fully visible. The clipping diagnosis (not stacking) fits my T534 probe, where the menu sat at top 5 and the hit test landed on the tab button.

REGRESSION, Projects page. The new clamp uses the menu's offsetParent box. On the Projects page the menu is mounted inside the outline (`.outline.library-tree`), whose top is about 210 px down the page, not at the top of the visible area. So in a short window, the Projects-page menu is pushed down to the outline's top + 8 and squeezed by the new inline max-height.
Probe (4 projects, slot run; shots node_modules/.cache/personal-word-beta/fp/T565-review/shots/lib-*.png):
- 420 px window: the menu starts at 222 and is 190 px tall, scrolling 85 px of its rows.
- 330 px window: the menu is 100 px tall and scrolls 175 px, with about 190 px of free room above it.
- tests/fb-folders.spec.ts:141 ("Move to folder works on the first mouse try when the row is partly below the fold") now fails every time: 2 of 2 alone, and 1 of 1 in a 70-test run. It passed at the earlier gates. Diagnosis in a 328 px window: the first menu sits at 218-316 with max-height 98 px, "Move to folder…" is at y 351, below the window, and the click lands outside, so the menu closes.

REQUIRED
1. src/components/ContextMenu.tsx placement effect: clamp the top to the box that actually clips the menu, not to offsetParent. That box is the nearest ancestor whose computed overflow-x or overflow-y is not "visible" (the sidebar's box under the tab strip; main.library on the Projects page), intersected with the window: top = max(MARGIN, clipTop + MARGIN). Keep the max-height fallback only for a menu taller than that room.
   Then run tests/fb-folders.spec.ts (all of it) and the specs that open Projects-page menus (fb-projects-meta, fb-folder-order, my-multiselect-projects, ob-sort-menu, my-trash-open, fp-set-aside) along with the card's acceptance specs.
   fb-folders:141 is the regression proof: it fails now and must pass.
   Also add a Projects-page case to tests/fp-context-menu-top.spec.ts: a 420 px window, right-click a project row, and the menu does not scroll.
   Note: worth checking that a scrolled main.library (its top is not negative; only the outline's is) still gives a sane clamp. My probe at 330 px with the list scrolled showed outline top 3 and menu top 11.
   Also from agent-9641's unfinished probe (passed on to me, not checked further here): with the Projects list scrolled, the outline's top was -386, which makes the new floor -378. In a window too short for the 275 px menu, the top can then go negative. Clamping to the clipping box with max(MARGIN, ...) as above covers this as well.

## Repair 1, 2026-12-07 (agent-0c35)
What changed
- src/components/ContextMenu.tsx placement effect: the top floor is now `max(MARGIN, clipTop + MARGIN)`, where clipTop is the visible top (rect top + clientTop) of the nearest box that clips the menu: starting at offsetParent (the containing block; only it and its ancestors can clip an absolutely positioned menu) and walking up to the first element whose computed overflow-x or overflow-y is not "visible". Sidebar: by reading the CSS (not measured), that is `.app` (overflow: clip), whose top is the bottom of the tab strip, the same line as before. Projects page: `main.library` (the scroller), not the outline (taken from the review, not measured). The `max(MARGIN, ...)` keeps a scrolled list (outline top far above the window) from giving a negative floor. Only the squeeze has fail-first proof; the menu-above-the-window case is covered by that line in code but was never seen failing (the 420 px scrolled half of the new test would probably not have caught it). The max-height fallback is unchanged and now only fires when the menu is taller than the room below that floor.
- tests/fp-context-menu-top.spec.ts: new case "a Projects-page row menu in a 420 px window stays inside the window and is not squeezed": six projects, right-click the row nearest mid-window, first with the list at the top and then scrolled to the bottom; the menu's top >= 0, bottom <= window height, and clientHeight == scrollHeight (not squeezed) when its natural height fits in the window less 16 px.

Fail-first (fp/FP25c-r1-fail.log, before the ContextMenu edit, rejected fix in place)
```
✘ fp-context-menu-top.spec.ts:44 FP25c: a Projects-page row menu in a 420 px window ...
  Error: the menu is not squeezed into a scroller (unscrolled list: {"top":222,"bottom":412,"vh":420,"natural":273,"shown":188})
✘ fb-folders.spec.ts:141 Move to folder works on the first mouse try ... (menu not found after clicking "Move to folder…")
2 failed, 1 skipped, 16 passed
```
(The scrolled half of the new case was not reached in that run because the unscrolled half failed first.)

Checks
- fp/FP25c-r1-pass.log, 16 specs (fp-context-menu-top, fb-folders, sidebar-context-menu, popover-bounds, split-view, ob-outline, fb-projects-meta, fb-folder-order, my-multiselect-projects, ob-sort-menu, my-trash-open, fp-set-aside, ob-pins, my-trash-sweep, ob-drag, my-duplicate): 158 passed, 2 failed, 15 skipped. fb-folders:141 and all three fp-context-menu-top cases pass.
  - ob-drag.spec.ts:217 (drag end line, no menu): passes alone (fp/FP25c-r1-alone.log), so a workers-3 flake.
  - popover-bounds.spec.ts:181 "toolbar popovers keep their recorded untouched-tree placement": fails alone too (Paragraph style width +9.7, Font family height +32, Page setup x/width). The spec never right-clicks or opens a ContextMenu (grep), so the placement effect changed here never runs in it. I did not show it passing with this edit reverted. Inferred cause: src/fonts/registry.ts (T533 FP24, interface font default, agent-66ab) was edited at 04:24 today, after the first FP25c pass where this spec passed. Reported to the coordinator in the done note and handback.
- fp/FP25c-r1-more.log (other specs that right-click, including the Projects-page column-header menus at the top of the outline): my-columns, my-columns-fields, my-columns-shots, appearance, layout-invariants: 81 passed, 8 skipped, 0 failed.
- TSC `npx tsc -b`: clean (exit 0).
- Screenshots (600 px sidebar case, unchanged look): node_modules/.cache/personal-word-beta/fp/FP25c-r1/*/menu-600-light.png and menu-600-dark.png.

Owner look: on the Projects page, shrink the window to about 420 px tall, scroll the list, right-click a project mid-list: the whole menu shows inside the window with no inner scrollbar. The sidebar case from the first pass is unchanged.

## Opus re-review of Repair 1, 2026-12-07 (agent-834c) -- APPROVED

- Fix: ContextMenu.tsx now takes the floor from the nearest ancestor that clips overflow (clipTop + 8), not offsetParent, and clears its own max-height before measuring. The window bottom still wins, so a menu is never pushed off the bottom.
- Fail-first: fp/FP25c-r1-fail.log shows the new fp-context-menu-top:44 (Projects page, 420 px) and fb-folders:141 failing before the repair; fp/FP25c-r1-pass.log shows both passing after it.
- My probe (scratch spec, slot run, shots in fp/T565-review/shots/r1-*.png):
  - Sidebar menus at 600/40, 600/300, 360, 300 and 800/780 stay inside the window, with the first row visible. They scroll only when the window is shorter than the menu (360: 27 px; 300: 87 px).
  - Projects-page menus at 420/330/300 heights, unscrolled and scrolled (this is the above-the-window case that was only covered in code): top 40 to 73, never negative, never off the bottom. At 420 and 330 the menu is full height (275 px, nothing scrolls). At 300 it scrolls 23 px, which is the least possible.
- Specs: fb-folders (all), fp-context-menu-top (all) and popover-bounds pass, except popover-bounds:181. That test passed at 04:18 (FP25c-pass3) and failed from 04:31, after FP24's font files changed at 04:24. Its diffs are font widths plus the extra "System" row, so it belongs to T533 under Decision 10, not to this task.
- ob-drag:217 failed once in the full run and passed alone (FP25c-r1-alone.log), so it is flaky, not a regression.
