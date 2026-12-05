# MY55b (T490): footer items drag and keyboard order

Worker: agent-30f0 (Claude Code, Haiku 5.5), for coordinator agent-3d9b.

## What changed
- src/settings/FooterItemsList.tsx (new): the Settings list. Chosen items come first in footer order, each with a grip (drag) and a checkbox; drag uses useDragReorder (same drop line and lifted row as CustomiseToolbar). Alt+Up/Down on a focused row moves it (same as CustomiseToolbar). Turned-off items follow, in default order, with no grip and no drag.
- src/settings/defs/footer.ts: custom render now returns FooterItemsList. footer.items shape unchanged (only the on ids, in display order). Default unchanged.
- src/components/PaneFooter.tsx: NOT changed. It already renders items in array order, so the drag result shows in the footer with no edit.
- tests/my-footer-order.spec.ts (new): 3 tests (drag, Alt+Arrow, survives reload).

## Decisions (plan differences, all small)
- Turned-off items sit below the chosen ones, in default order, with no drag. Drag only reorders the chosen block. This follows the stored shape (footer.items holds only the chosen ids).
- No new CSS file: a new CSS file would need a layoutBudget.json line (coordinator-held). The grip uses inline cursor and display styles. No spacing values set.
- The list is a separate component file outside src/settings/defs, as asked. No test file in defs.

## Fail-first
Saved output: docs/agent-work/2026-12-01-make-it-yours/notes/MY55b-fail-first.log
Before the fix: 3 failed (drag: no grip; Alt+Arrow: no focusable row; reload: order not kept).

## Checks (after the fix)
- Slot run (light), MY_SHOTS set: tests/my-footer-order.spec.ts tests/my-shell.spec.ts tests/my-settings-tabs.spec.ts tests/layout-invariants.spec.ts: 77 passed, 10 skipped, 0 failed. Log: node_modules/.cache/personal-word-beta/T490-final.log
- Slot run (dark): tests/my-footer-order.spec.ts: 3 passed.
- npx vitest run src/layoutPrimitives.test.ts: 3 passed.
- npx tsc -b: exit 0.

## Shots (node_modules/.cache/personal-word-beta/T490-shots/)
- footer-order-mid-drag-light.png, footer-order-mid-drag-dark.png (Settings list mid-drag)
- footer-order-light.png, footer-order-dark.png (footer after the drag)
- footer-light.png (existing my-shell footer shot, light only)

## Opus review, 2026-12-03

REJECTED (Opus agent-7bc0, 2026-12-03). Checked: footer.items shape, parse and default (pages, goal, words) unchanged from T407; PaneFooter untouched; no CSS file, no budget line; tsc -b 0; vitest layoutPrimitives + src/settings 84 passed; review slot run of tests/my-footer-order.spec.ts 3 passed. Required:
1. src/settings/FooterItemsList.tsx:64-67: drag must start from the whole row, as CustomiseToolbar.tsx:70-72 and the sidebar bottom rows (ProjectSidebar.tsx onRow) do; neither has a grip as the only hit area. Skip only presses on the checkbox (closest("input")): the text sits inside the label, so the toolbar's "input, label" skip would leave nothing to drag; the hook keeps moves under 5 px as clicks and swallows the click after a real drag, so a press on the label text still toggles. The grip becomes decoration (<GripVertical size={16} aria-hidden="true" />, no data-footer-grip hit area), and cursor: grab goes on the row (merge into row.style or an existing class), not on the grip span (line 79 inline style goes). A grip-only 16 px control would need the 24x24 hit area and icon magnify (design-system items 3 and 7), i.e. a new exception.
2. Turned-off rows (line 92) put their checkbox about 16 px left of the chosen rows' (shots footer-order-mid-drag-light/dark: x 674 vs 690). The empty span has no width. Give it the grip's width with no new spacing (for example the same GripVertical with visibility hidden, aria-hidden) so every checkbox shares one left edge.
3. Focus is lost on every toggle: chosen and off are two keyed arrays, so a row that changes block remounts and Space on its checkbox leaves focus on body. After toggle, refocus that item's checkbox (as moveBy does). Add a test: check an off item with Space, expect its checkbox focused; uncheck with Space, same.
4. tests/my-footer-order.spec.ts dragRow: start the drag from the row body (not [data-footer-grip]) so the test proves item 1; re-run the spec once light and dark and add one Settings shot at a narrow width (about 900 px) where the long "Words selected" label may wrap.
Rulings: turned-off items below the chosen ones and not draggable: ACCEPTED (footer.items holds only the on ids and must keep its shape; the toolbar keeps hidden groups in place only because it stores order and hidden apart; the task text allows below). Keyboard: Alt+Up/Down from the checkbox, same handler and same (no) visible hint as the toolbar: ACCEPTED; no extra row tab stop needed.
Notes (not blocking): footer.ts:24 comment "Items keep the order they were turned on in" is now stale (order is set by drag too); parse accepts duplicate ids (pre-existing, T407) which would collide React keys; fail-first log line numbers (51/73/89) predate a later trim of the spec.

## Repair after the Opus review (agent-2340, Claude Code Opus 5.5, 2026-12-03)
1. Drag starts from the whole row (FooterItemsList.tsx onPointerDown skips only `closest("input")`). The grip is plain decoration (`<GripVertical size={16} aria-hidden="true" />`, no `data-footer-grip`). `cursor: grab` is merged into the row's style and left out while the row is lifted, so drag-reorder.css's `grabbing` still applies.
2. Turned-off rows carry the same 16 px GripVertical with `visibility: hidden` (aria-hidden) in place of the empty span, so every checkbox shares one left edge. No new spacing, no CSS file, layoutBudget.json untouched.
3. `toggle` puts focus back on that item's checkbox after the next frame (same way as moveBy).
4. Spec: dragRow now starts from the middle of the row body. New test: at 900 px wide, Space checks Reading time and its checkbox stays focused, Space unchecks it and it stays focused, then the Reading time and Words checkboxes have the same x; shot footer-settings-900.
Also fixed the stale comment in src/settings/defs/footer.ts (reviewer's non-blocking note). Duplicate ids in parse (pre-existing, T407) left as is.

Fail-first (before the repair, built from the old FooterItemsList.tsx): notes/MY55b-fail-first-2.log: 2 failed, 2 passed. Drag from the row body: footer read "251 words2 min read" (order unchanged). Space toggle: expected focused, received inactive. (The alignment check sits after the focus check, so it did not run there; the earlier shots measured x 674 vs 690.)

Checks after the repair:
- Slot run, light, MY_SHOTS: tests/my-footer-order.spec.ts tests/my-settings-tabs.spec.ts tests/layout-invariants.spec.ts: 70 passed, 10 skipped, 0 failed; dark my-footer-order: 4 passed (log node_modules/.cache/personal-word-beta/T490-final2.log).
- tests/my-shell.spec.ts (also checks footer items in Settings): 8 passed (T490-shell.log).
- After the last spec edit (scroll the Footer section into view before the 900 px shot), my-footer-order light 4 passed, dark 4 passed (T490-final3.log).
- npx vitest run src/layoutPrimitives.test.ts: 3 passed. npx tsc -b: exit 0.
- At 900 px the settings form is under 560 px, so the existing container rule puts the list on its own line under "Footer items" / "Every project" / Reset; "Words selected (only while text is selected)" fits on one line there, nothing wraps. Focusing a checkbox scrolls the Settings panel so that line hides under the tabs; the spec scrolls the section back before the shot.
- Shots (node_modules/.cache/personal-word-beta/T490-shots/): footer-order-mid-drag-light/dark, footer-order-light/dark, footer-settings-900-light/dark.
- Not checked in macOS WebKit (CLAIMED): row drag from label text, grab cursor, refocus after toggle.

## Opus review, 2026-12-03 (second review)

APPROVED (Opus agent-80a9, second review, 2026-12-03). All four required items from the first review are fixed. 1. FooterItemsList.tsx:67-70: drag starts from the whole row and skips only closest("input"), matching CustomiseToolbar.tsx:70-73 (which skips "input, label" only because its text sits outside the label); the hook keeps moves under 5 px as clicks and swallows the click after a real drag; the grip is decoration (aria-hidden); cursor: grab sits on the row and is dropped while lifted, so drag-reorder.css's grabbing applies. 2. Ruling: the hidden grip (line 90, GripVertical 16 px, visibility hidden, aria-hidden) is ACCEPTED. It is the only way to match grip width plus gap-3 exactly with no new CSS: .indent and .depth (layout.css:100-107) step by --slot, which is a different width. A visibility-hidden SVG is already out of the accessibility tree and aria-hidden makes doubly sure, so screen readers do not hear it. outline.css:308 uses the same visibility-hidden pattern. 3. toggle (lines 46-51) refocuses the item's checkbox on the next frame, the same way moveBy does; spec test 4 presses Space twice and checks focus both times. 4. dragRow presses the row middle, not a grip; 900 px shots exist and look right in light and dark (checkboxes share one left edge, focus ring shows, no wrap). Fail-first MY55b-fail-first-2.log: 2 failed before the repair (row-body drag; Space focus); the alignment assert was masked there but the earlier shots measured x 674 vs 690. Checked: tsc -b 0; vitest layoutPrimitives + src/settings 84 passed; my slot run of tests/my-footer-order.spec.ts: light 4 passed, dark 4 passed; my footer shot shows the dragged order (pages, 2 min read, 251 words). No CSS file, layoutBudget.json untouched, footer.items shape and default unchanged.
Focus scroll under the tabs: NOT caused by T490. A probe across all 31 other checkboxes in Settings > Writing at 900x720 showed that Chromium's focus() centres any control below the fold in the scrolling panel (element top about 467 in a panel from 260 to 688), so the heading of a tall section (Toolbar, Prose check, Caret and selection) goes under the tabs too. Follow-up, optional, other task: src/settings/settings-page.css:16-26 (the scrolling .tabs-panel) could get scroll-padding-block-start if the owner wants the section heading kept in view; check in WebKit first, which may scroll differently.
Notes (not blocking): drag from the label text, the grab cursor and the refocus are not checked in macOS WebKit (CLAIMED). parse still accepts duplicate ids (pre-existing, T407).
