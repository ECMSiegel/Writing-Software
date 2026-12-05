# MY58c (T491) notes

## Failing run (before fix), slot 1, tests/my-menu-scroll.spec.ts

```
test-slot: 02:39:20 got slot 1 (T491 MY58c) port=1420 outdir=dist
vite v7.3.7 building client environment for production...
transforming...
✓ 2273 modules transformed.
rendering chunks...
computing gzip size...
- Using dynamic import() to code-split the application
- Use build.rollupOptions.output.manualChunks to improve chunking: https://rollupjs.org/configuration-options/#output-manualchunks
- Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.
✓ built in 39.87s
> personal-word@0.3.0 test:e2e
> playwright test tests/my-menu-scroll.spec.ts --trace off --output node_modules/.cache/personal-word-beta/T491-out
Running 1 test using 1 worker
  ✘  1 tests/my-menu-scroll.spec.ts:25:1 › a long menu stays open when scrolled inside, and a scroll behind it still closes it (1.5m)
  1) tests/my-menu-scroll.spec.ts:25:1 › a long menu stays open when scrolled inside, and a scroll behind it still closes it 
    Test timeout of 90000ms exceeded.
    Error: locator.click: Test timeout of 90000ms exceeded.
    Call log:
      - waiting for getByRole('menu').getByRole('menuitem').last()
      43 |   const last = menu(page).getByRole("menuitem").last();
      44 |   await expect(last).toBeInViewport();
    > 45 |   await last.click();
         |              ^
      46 |   await expect(menu(page)).toHaveCount(0);
      47 |
      48 |   // Reopen, then scroll the sidebar behind it: the menu closes.
        at /Users/ethansiegel/Local Projects/VC Projects/Project 13 - Word Processor/tests/my-menu-scroll.spec.ts:45:14
    Error Context: node_modules/.cache/personal-word-beta/T491-out/my-menu-scroll-a-long-menu-aebb5-l-behind-it-still-closes-it/error-context.md
  1 failed
    tests/my-menu-scroll.spec.ts:25:1 › a long menu stays open when scrolled inside, and a scroll behind it still closes it 
test-slot: 02:41:54 slot 1 released (T491 MY58c) status=1
exit 1
```

## Fix
src/components/ContextMenu.tsx, scrolled handler: a scroll whose target is inside the menu now returns early (menu stays open). Other scrolls keep the old rule.

## Plan differences
- The sidebar-scroll step first used a wheel over the sidebar; it did not scroll, so the menu-close check was not exercised. The test now scrolls the sidebar's own scroll container and asserts it moved.

## Results after fix
- tests/my-menu-scroll.spec.ts: 1 passed (6.7s), slot 1.
- Slot run, 6 specs (my-menu-scroll, sidebar-context-menu, fb-sort-menu, ob-sort-menu, sb-table-menu-flip, w9-font-menu): 31 passed, 8 skipped, 1 failed (my spec, before the sidebar-scroll edit; passes after).
- tests/fb-folders.spec.ts --repeat-each 3: 45 passed, 3 skipped (the same skip each repeat), 0 failed.
- npx tsc -b: exit 0.

## Opus review, 2026-12-03 (agent-622e)

REJECT (Opus review 2026-12-03). The scroll fix is right, but it does not cause the one defect below. Checks: (a) the diff is only the early return at src/components/ContextMenu.tsx:161-162. The menu renders in place under .sidebar, with no portal and no submenu, so menu.contains(t) covers the swatch row too. (b) Every other scroll keeps the old rule. A probe confirms it: a scroll of the editor's .writer-scroll left the menu open, and a document scroll closed it. The spec's sidebar step scrolls DIV.sidebar-groups, a child of the host, and asserts it moved. (c) The fail-first run in the notes is real, and so is the pass after the fix. (d) fb-folders --repeat-each 3 shows 45 passed and 0 failed in T491-pass.log, with 'in Color' passing 3/3. (e) My slot run of my-menu-scroll and sidebar-context-menu: 16 passed, 4 skipped, and my-menu-scroll passed. (f) tsc -b exits 0. (g) Escape closes the menu.
REQUIRED: 1. src/components/ContextMenu.tsx:105-110 (highlightAt). The arrow keys and End do not keep the highlighted row visible. The probe used a 900x420 window and the section menu, whose 10 rows need 337px against the 320px cap. ArrowDown and End stop on "Split section at cursor", and the row sits at top 302 / bottom 334 inside a 318px menu with scrollTop 0, so it is cut off. The 320px cap means this menu overflows at every window height. The defect existed before this change, but this task's fix is what makes the cure safe: before it, any scroll inside the menu closed it. Required fix: after the highlight moves, adjust the menu's OWN scrollTop so the row (or the swatch row) is fully inside the menu. Do not use plain scrollIntoView unless you show that it scrolls no ancestor: a scroll of .sidebar or the page would close the menu. 2. tests/my-menu-scroll.spec.ts: add a keyboard step. Open the menu and press End (and ArrowDown to the last row). Assert the row is fully inside the menu's box and the menu is still open. Show that it fails before fix 1.
NOTES (non-blocking): the in-menu wheel step never asserts that the menu's scrollTop moved. The fail-first run failed only through a 90-second click timeout, because line 42 raced the scroll; assert scrollTop > 0 after the wheel. The sidebar finder at spec lines 53-55 skips the menu only by 1px (337-318=19 is under the 20 threshold), so exclude [role="menu"] explicitly. No owner question: keyboard access is already a project rule.

## Rework after the rejection (agent-7bce, 2026-12-03)

### Fix 1: keyboard keeps the highlighted row inside the menu
src/components/ContextMenu.tsx: `highlightAt` now calls a new `reveal(index)`, which finds the row
(`${id}-${index}`, or the swatch row's `[role="group"]`) and moves only the menu's own `scrollTop`
so the row is fully inside the menu's client box. No `scrollIntoView`, so nothing behind the menu
scrolls (that scroll would close it). The two swatch `focus()` calls in `highlightAt` now pass
`{ preventScroll: true }` for the same reason; `reveal` does the menu's scroll instead.
The menu's own scroll event is already ignored by the earlier early return.

### Fix 2 and the notes: tests/my-menu-scroll.spec.ts
- Wheel step: `expect.poll(scrollTop).toBeGreaterThan(0)` after the wheel.
- Sidebar finder skips anything inside `[role="menu"]`.
- New keyboard step: reopen the menu (row re-measured after the sidebar scroll), press End: the
  highlighted row is the last enabled row, fully inside the menu's box, and the menu is open; Home:
  inside; then ArrowDown to the last row, checking "inside" after every press; menu still open.

### Fail-first (before fix 1; spec already changed), slot 2, log node_modules/.cache/personal-word-beta/T491-r2-fail.log
```
Running 1 test using 1 worker
  ✘  1 tests/my-menu-scroll.spec.ts:25:1 › a long menu stays open when scrolled inside, and a scroll behind it still closes it (5.0s)
    Error: expect(received).toBe(expected) // Object.is equality
    Expected: "inside"
    Received: "row 310-342, menu 9-327"
    > 88 |   expect(await highlightedInside()).toBe("inside");
  1 failed
test-slot: 03:04:14 slot 2 released (T491 MY58c) status=1
```
(The new wheel-step scrollTop assertion passed in that run, so the failure is the End step.)

### After fix 1, slot 2, log node_modules/.cache/personal-word-beta/T491-r2-pass.log
my-menu-scroll, sidebar-context-menu, my-multiselect-projects, fb-folders:
`41 passed (1.1m)`, `6 skipped` (the MY_SHOTS screenshot tests), 0 failed; `slot 2 released status=0`.
`npx tsc -b`: exit 0.

### Plan differences
- None beyond the review's list. The swatch `focus()` calls gained `preventScroll` (needed so a
  focus scroll cannot move the sidebar; `reveal` scrolls the menu instead).

## Opus review, 2026-12-03 (second review, agent-6e43)

APPROVE (Opus second review 2026-12-03). Both required changes are in. (1) src/components/ContextMenu.tsx:110-125: highlightAt calls reveal(index), which moves only the menu's own scrollTop (no scrollIntoView). A menu that needs no scroll has every row inside its client box, so reveal changes nothing (and scrollTop on a non-scrolling box is a no-op). The swatch row is revealed by its [role=group]; the swatch focus() calls at :107-108 pass preventScroll. Upward moves: r.top < top lowers scrollTop, so Home from the bottom and ArrowUp onto a row above the scrolled top both bring the row back; the spec's Home-after-End step covers it. The menu's own scroll event is ignored by the early return at :177. (2) tests/my-menu-scroll.spec.ts:68-97 presses End, Home and ArrowDown to the last row, checks row-inside-menu after each and the menu open; fail-first is real (T491-r2-fail.log: "row 310-342, menu 9-327" at End). Both earlier notes are in (:42 scrollTop poll, :56 menu excluded). My slot run of my-menu-scroll + sidebar-context-menu: 16 passed, 4 skipped, 0 failed, slot 2 released status=0 (T491-r2-review.log). npx tsc -b exit 0. Diff limited to registered paths. NOTES (non-blocking): moveSwatch at :128-129 still calls focus() without preventScroll; after reveal the row is already inside, so it is harmless today, but adding preventScroll there would match. Home aligns the first row to the menu's padding edge, so the top padding stays scrolled off (cosmetic). Plan differences: the swatch preventScroll is accepted.
