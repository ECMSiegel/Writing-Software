# FP25b -- Dropdowns really stop at 320 px

## What changed
- src/components/Popover.tsx: the inline max-height is cleared before measuring, then set to min(room, the stylesheet's computed max-height), the way max-width already works. Context menus (no 320 cap, `calc(100vh - 16px)`) still get the window height.
- tests/sidebar-context-menu.spec.ts FP25 case 3: opens the real Settings > Appearance > Interface font Dropdown (edge placement; Font family in the toolbar is cover style and never showed the bug) and asserts its drawn height <= 320 and that it scrolls; the context-menu half is unchanged.
- tests/popover-bounds.spec.ts: `lastItemBottom` scrolls the last item into view first, because Source type (about 355 px of items) now correctly scrolls inside its 320 px cap; the check stays "last item reachable, not cut".

## Fail-first (fp/FP25b-fail2.log, before the Popover change)
```
✘ 3 FP25: a long Dropdown stops at 320 px as drawn; a context menu does not
    Expected: <= 320   Received: 328
```
(fp/FP25b-fail.log: the toolbar Font family version passed before the fix, so it was the wrong probe.)

## Checks
- fp/FP25b-pass.log: sidebar-context-menu, popover-bounds, t10-dropdown-label, ob-sort-menu, my-toolbar: 38 passed, 1 failed (popover-bounds "Source type last item is cut": the test assumed no scroll; fixed as above).
- fp/FP25b-pass2.log: popover-bounds, of6-recent-fonts, w9-fonts, editor-toolbar, my-toolbar-more: 39 passed, 1 failed (my-toolbar-more "Enter on More-menu buttons", a toolbar spec another task is editing); fp/FP25b-pass3.log: my-toolbar-more alone 8 passed (flaky under load).
- TSC: see done note.

## Plan differences
- Plan says one test file; popover-bounds.spec.ts also changed (above), registered on T564.
- Reviewer note: .appearance-fonts__menu .dropdown-menu (appearance-settings.css:33, max-height min(22rem,60vh)) ties in specificity with the 320 cap; the measured Interface font menu is 320 so the cap wins today by import order. Not touched.

## Owner look
Settings > Appearance > Interface font: the list stops at 320 px and scrolls. Right-click menus still use the full window height.

## Opus review, 2026-12-07 (agent-834c) -- APPROVED
Checks (mine, slot run, log node_modules/.cache/personal-word-beta/fp/T564-review): E2E sidebar-context-menu, popover-bounds, t10-dropdown-label, ob-sort-menu, my-toolbar: 39 passed, 8 skipped (screenshot cases behind env switches). Fail-first fp/FP25b-fail2.log is real (328 > 320 before the change). My T534 probe rerun on this tree: the toolbar Font family Dropdown with 30 extra rows is now 320 px (was 784.5 px); with its own 7 rows it stays 232 px. Popover.tsx change is the same pattern as max-width (:204-206); the only popovers with a stylesheet max-height are .dropdown-menu users (Dropdown, sort menu, Align menu), so other popovers (toolbar panels, Export menu, Peek, table menu) read "none" and keep today's height. Context menu is not a Popover and is untouched (case 3's second half still reads 784px). popover-bounds lastItemBottom now scrolls the last item into view first: still fails if the item is cut and cannot be reached; fine.

Notes, not blocking:
1. The notes' claim "Font family in the toolbar is cover style" is wrong: src/toolbar/groups/font.tsx passes no `cover`, so it is edge-placed and had the bug; it passed in fp/FP25b-fail.log only because its 7 options are 232 px tall. Case 3 using Interface font is still a valid real-Dropdown proof.
2. Placement still decides up/down from the uncapped content height (Popover.tsx popupHeight: popup.scrollHeight, both placePopover calls). Now that the cap is real, a long Dropdown with between 320 px and its full height of room below, and more room above, opens upward although 320 px would fit below. It flipped the same way before this change, so not a regression. Optional follow-up: pass min(scrollHeight, stylesheet max-height) as popupHeight.
3. src/settings/appearance-settings.css:33-35 (.appearance-fonts__menu .dropdown-menu max-height: min(22rem, 60vh)) now loses the specificity tie to .dropdown-menu.dropdown-capped (measured 320 px), so it is a dead declaration. Checklist line 2 says delete, not override: whoever next owns that file should delete the max-height line (keep or drop overflow-y as the .popover shell already scrolls).
