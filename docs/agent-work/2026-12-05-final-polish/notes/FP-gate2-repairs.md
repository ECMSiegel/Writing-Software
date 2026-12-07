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

### Opus review of T537 (gate 2), 2026-12-07 (agent-834c) -- APPROVED
1. **Commit a59c73b** (86 files, local only). Every changed file of T529-T536 and T564-T567 is in it. The 11 registered paths left out have no changes in the tree (registered, never edited, e.g. context-menu.css, TimeSlider.tsx and ImportPreview.tsx, which the FP23 repair ruled framed: no fade). Nothing from team/, HANDOFF, owner shots or __pycache__, and no Co-Authored-By line.
2. **Evidence matches the T537 note.**
   - tsc 0, BUDGET 3/3, GUARDS 1/1, cargo 152 passed.
   - vitest: 1 failure, libraryStore "a page edit still being written is kept". My three reruns: 6/6 each, so it is flaky.
   - e2e 1210 passed, 2 failed (editor-toolbar:76 and my-menu-scroll:25); gate2-rerun.log after the fixes: 18/18.
   - PARITY record and check: 50 passed each; docs/ unchanged.
3. **PARITY re-baseline** (parity-before-wave2 against parity, 50 files; the stylesheet list is unchanged):
   - font-family 16344, plus width, height, margin-left, left and right shifts that follow from the font: text spans 17 -> 16 and 20 -> 18, page-label left +1.8, the Font family current row moves to System.
   - The rest is not the font but approved Wave 2 changes, each accounted for:
     - context menu max-height 320 -> 884 (FP25);
     - export menu 241 -> 243 (FP25d);
     - More popover 744 -> 650 and its new toolbar-anchor keys (FP26 Align);
     - `dropdown-capped` in the popover keys (FP25b);
     - dialog-normal and the dialog-close X (FP22);
     - two hidden file inputs gone from the Projects page (FP20).
   - So "font alone" is not literally true, but every difference traces to the font or to an approved task. Nothing is unexplained.
4. **git status:** only team/ files are modified; no Wave 2 source or test change is left outside the commit.
