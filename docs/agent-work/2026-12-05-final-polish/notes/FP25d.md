# FP25d (T566): a Dropdown that fits does not scroll by 2 px

## What changed
- src/components/Popover.tsx: both `popupHeight` reads (natural and re-measured) now add the border, `popup.scrollHeight + popup.offsetHeight - popup.clientHeight`. scrollHeight excludes borders but the inline max-height is border-box, so it was 2 px short. 320 px cap, context-menu clamp and the no-fade state are untouched.
- tests/popover-bounds.spec.ts: new test "a Dropdown that fits its content does not scroll (FP25d)" (sidebar status dropdown, toolbar Font family).
- tests/fixtures/popover-baseline-rects.json: Font family 264 -> 266, Editor zoom 168 -> 170, Paragraph style 104 -> 106 (the recorded heights were the 2 px short buggy ones; x, y, width unchanged). Registered to T566 for this.

## Fail first (before the fix)
    Expected: <= 102
    Received:    104     (tests/popover-bounds.spec.ts:252, status dropdown scrollHeight vs clientHeight)

## After
E2E of the six card specs: 53 passed, 8 skipped (screenshot-only cases), 0 failed. `npx tsc -b`: clean.
Log: node_modules/.cache/personal-word-beta/fp25d-5.log

## Plan differences
- Card says: fix likely only in Popover.tsx. Code says: the toolbar-baseline fixture recorded the buggy heights, so three entries moved +2 (fixture, path above).

## Opus review, 2026-12-07 (agent-834c) -- APPROVED

- Cause and fix confirmed. `scrollHeight` leaves out the 1 px top and bottom borders, while the inline max-height is border-box. Both `popupHeight` reads now add `offsetHeight - clientHeight`. That is the smallest fix, and it is the only change in Popover.tsx for this task.
- My probe (scratch spec, slot run, 1440x900; exact sizes):
  - Editor zoom 170 (content 168), Paragraph style 106 (104), Font family 266 (264), sidebar status dropdown 106 (104). Each shows its whole content with no scroll and equals content + 2. The three fixture values match.
  - Long sort menu: exactly 320 px tall and scrolling, so the cap holds (not 322).
  - Settings > Interface font: 286 px, limited by the room in the window, which is unchanged behaviour.
- Context menus are unchanged: ContextMenu.tsx does not use Popover.tsx. At 600 px the menu has its natural height with no inline cap; at 320 px it is 272 px and scrolls inside the window.
- Specs: popover-bounds (including the new FP25d test and the toolbar baseline at :181), sidebar-context-menu, my-document-fonts and my-settings-rows: 44 passed, 7 skipped. The worker's card run is fp25d-5.log (53 passed, 8 skipped). Fail-first is recorded (104 > 102).
- Plan difference accepted: the three +2 heights in the fixture are this task's (Decision 10). The fixture's x and width changes in the same uncommitted diff are T533's.
