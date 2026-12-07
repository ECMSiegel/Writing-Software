# FP gate-2 repairs

## T567 -- short-window context menu "72 px and cannot scroll" (agent-28ab, 2026-12-07)

**No source change. The menu code was right; the spec clicked the wrong row.**

### Cause
tests/my-menu-scroll.spec.ts:27-30 (before this repair): at 300 px the spec right-clicked the first
manuscript row's centre (y 176). The sidebar's bottom feature rows (nav "Project features",
y 170-300, 130 px tall) cover that point, so the click hit the "Read manuscript" row and opened its
two-item menu ("Move up", "Move down"). A two-item menu of 72 px with scrollHeight = clientHeight is
correct. src/components/ContextMenu.tsx and context-menu.css were not involved.

Probe (fp/T567-probe1.log, spec with logging, untouched source):
```
PROBE row {"x":0,"y":160,"width":229,"height":32}
 "hit": "BUTTON.group-title ... top 174, bottom 198"
 "nav": "NAV.sidebar-bottom-groups[Project features] ... top 170, bottom 300"
PROBE menu {"label":"Read manuscript actions","style":"left: 30px; top: 144px;","sh":72,"ch":72,
  "items":["Move up","Move down"]}
Error: menu scrollHeight, clientHeight, top, window: 72, 72, 172, 300
```
Corroboration: tests/sidebar-context-menu.spec.ts:423 (FP25, 300 px) opens the section menu by
dispatching contextmenu on the row itself, and it scrolls and stays inside the window (passes below).

### Fix (tests/my-menu-scroll.spec.ts only)
- Window 340 px instead of 300: the section menu (about 339 px) still must scroll (room 340 - 48 =
  292 px), and the first row (y 160-192) is clear of the bottom rows (start at 210).
- New helper `rightClickRow`: before each of the three right-clicks it checks that
  `elementFromPoint` at the click point is inside the row ("nothing covers the row at x, y"), so a
  covered row fails loudly instead of opening another row's menu.
- The diagnostic now reports the menu's label, item count, scrollHeight, clientHeight, top, bottom
  and window height, and the test also checks the menu's bottom is inside the window.
- Unchanged: wheel scroll inside the menu then click the last item; a sidebar scroll closes it;
  End / Home / ArrowDown through every enabled row keep the highlighted row inside the menu.

### Checks
- Before: fp/T567-probe1.log (above), 1 failed.
- After: fp/T567-pass.log, slot run of my-menu-scroll, fp-context-menu-top, sidebar-context-menu,
  fb-folders, popover-bounds, split-view: **70 passed, 5 skipped, 0 failed**.
- TSC `npx tsc -b`: exit 0.

### Observation (not fixed, owner may want to look)
In windows shorter than about 322 px the first manuscript row is partly hidden behind the bottom
feature rows (Read, Comments, History, Settings); the list area above them is very small. That is
ordinary scrolling of the list, not a menu fault.

### Plan differences
- Task says: suspect ContextMenu.tsx placement (FP25c clamp + inline max-height) or
  context-menu.css. Code says: the clamp and max-height work (section menu scrolls at 340 px and at
  300 px in sidebar-context-menu.spec.ts:423); the fault was the spec's click point
  (tests/my-menu-scroll.spec.ts:30 before). No source file changed.

### Opus review of T567, 2026-12-07 (agent-834c) -- APPROVED
1. **Cause is real.** In fp/T567-probe1.log, at 300 px the bottom nav "Project features" spans y 170-300 and covers the click point (y 176) on the first section row (y 160-192). The hit landed on the Read heading button, which correctly opened the 2-item "Read manuscript actions" menu (72 px, no scroll). No source change was needed.
2. **The test is not weakened, and is stricter.** Logged on my alone-run: the section menu "Opening actions" has 10 items, scrollHeight 337 and clientHeight 290, so it scrolls by 47 px and spans top 36 to bottom 328 in the 340 px window.
   - Still checked: the menu must scroll, the wheel scrolls it and the last item is clicked, a scroll behind it closes it, and End/Home/ArrowDown reach every enabled row.
   - Newly checked: nothing covers the click point (elementFromPoint), and the menu's bottom is inside the window.
3. **300 vs 340 hides nothing the owner can see.** src-tauri/tauri.conf.json sets minHeight 600, so the real app cannot get a window short enough (under about 322 px) for the bottom rows to cover the list. It is a preview-only state, worth at most a limitations note.
4. **The spec passes alone.** Slot run: tests/my-menu-scroll.spec.ts 1 passed. The worker's 6-spec run (fp/T567-pass.log) gave 70 passed, 5 skipped.
