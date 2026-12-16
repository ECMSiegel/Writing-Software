# PJ-5 -- The sort menu shows all four groups (T900)

Status: CLAIMED (Chromium only; never verified in the built Mac app).

## What changed
- `src/library/SortMenu.tsx`: changed the `Popover`'s `className` from `"dropdown-menu dropdown-capped menu"` to `"dropdown-menu menu"`. Neither `src/components/dropdown.css` nor `src/components/Dropdown.tsx` was touched, so the shared `Dropdown` keeps its 320 px cap.
- `tests/pj-sort-menu.spec.ts` (created; initial draft left by `w1-hydrogen-d`, extended with the 862x682 stop-and-ask bounds/overlap assertion and 862x682 + 850x600 screenshot captures): verifies that at 1240x900 the sort menu shows all four groups without scrolling (`scrollHeight <= clientHeight + 1`) and "Relative dates" is fully inside the viewport, that at 862x682 it stays inside the viewport without covering its own trigger button, and that at 1100x500 it scrolls (`scrollHeight > clientHeight`) and stays inside the viewport.

## Stop-and-ask checks
- At 862 x 682: menu stays inside the viewport (`top >= 0`, `bottom <= 682`, `left >= 0`, `right <= 862`) and does not overlap its own trigger button (`overlapsTrigger === false`). Verified in `tests/pj-sort-menu.spec.ts` and visually in `pj5-sort-menu-862x682-light.png` / `pj5-sort-menu-862x682-dark.png`.
- `tests/ob-sort-menu.spec.ts` "L-new-2: Home and End in a cut-off sort menu bring the first and last group into view" still finds a cut-off menu at 1100 x 500 and passes.

## Fail-first output
Before editing `src/library/SortMenu.tsx`:
Command: `scripts/test-slot.sh "PJ-5-fail-first" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/pj-sort-menu.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/PJ-5-ff'`

```text
  1) tests/pj-sort-menu.spec.ts:46:1 › sort menu shows all four groups without scrolling at 1240x900 and scrolls inside 1100x500 

    Error: expect(received).toBeLessThanOrEqual(expected)

    Expected: <= 319
    Received:    527

      49 |   const menu = await openSortMenu(page);
      50 |   const dims = await menu.evaluate((m) => ({ scrollHeight: m.scrollHeight, clientHeight: m.clientHeight }));
    > 51 |   expect(dims.scrollHeight).toBeLessThanOrEqual(dims.clientHeight + 1);
         |                             ^

  1 failed
    tests/pj-sort-menu.spec.ts:46:1 › sort menu shows all four groups without scrolling at 1240x900 and scrolls inside 1100x500 
  6 passed (18.7s)
test-slot: 23:13:19 slot 2 released (PJ-5-fail-first) status=1
```

## Check output

### 1. TSC
Command: `npx tsc -b`
First run during concurrent edit of `src/research/chicago/initialPeriod.test.ts` (owned by `w1b-codex-a` via T843 FX-22) reported 2 errors in that file only, 0 in PJ-5 files. Re-run after T843 updated:
```text
Command exited with code 0.
No output from the command.
```

### 2. Test-file TSC (WORKER-BRIEF.md)
Command: `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/pj-sort-menu.spec.ts`
```text
Command exited with code 0.
No output from the command.
```

### 3. BUDGET
Command: `npm test -- src/layoutPrimitives.test.ts`
```text
 ✓ src/layoutPrimitives.test.ts (3 tests) 120ms
   ✓ layout primitives guard (3)
     ✓ (a) hand-written spacing per CSS file equals src/layoutBudget.json 69ms
     ✓ (b) every z-index of 10 or more is a --layer-* token 43ms
     ✓ (c) layout.css takes sizes from tokens only 2ms

 Test Files  1 passed (1)
      Tests  3 passed (3)
```

### 4. GUARDS
Command: `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`
```text
 ✓ src/nativeControls.test.ts (1 test) 429ms
 ✓ src/testEvidence.test.ts (1 test) 302ms
 ✓ src/productName.test.ts (31 tests) 716ms

 Test Files  3 passed (3)
      Tests  33 passed (33)
```

### 5. E2E
Command: `scripts/test-slot.sh "PJ-5" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/pj-sort-menu.spec.ts tests/ob-sort-menu.spec.ts tests/fb-sort-menu.spec.ts tests/sidebar-context-menu.spec.ts tests/popover-bounds.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/PJ-5'`

```text
  1 failed
    tests/sidebar-context-menu.spec.ts:511:3 › floating sidebar › floating: no separators above the bottom rows; the menu still opens at the pointer 
  8 skipped
  48 passed (1.7m)
test-slot: 23:20:33 slot 1 released (PJ-5) status=1
```

Re-run of `tests/sidebar-context-menu.spec.ts` alone (confirming the single 3-worker flake passes cleanly):
Command: `scripts/test-slot.sh "PJ-5-rerun" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/sidebar-context-menu.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/PJ-5-scm'`
```text
  4 skipped
  18 passed (48.6s)
test-slot: 23:25:32 slot 2 released (PJ-5-rerun) status=0
```

#### Executed and skipped breakdown by file (matches BASELINE.md)
- `tests/pj-sort-menu.spec.ts` (new, 11 passed, 0 skipped):
  - `sort menu shows all four groups without scrolling at 1240x900 and scrolls inside 1100x500`
  - `sort menu open screenshot 2560x1415 light`
  - `sort menu open screenshot 2560x1415 dark`
  - `sort menu open screenshot 1240x900 light`
  - `sort menu open screenshot 1240x900 dark`
  - `sort menu open screenshot 1240x840 light`
  - `sort menu open screenshot 1240x840 dark`
  - `sort menu open screenshot 862x682 light`
  - `sort menu open screenshot 862x682 dark`
  - `sort menu open screenshot 850x600 light`
  - `sort menu open screenshot 850x600 dark`
- `tests/ob-sort-menu.spec.ts` (BASELINE: 8 passed, 4 skipped -> 8 passed, 4 skipped; skipped: the 4 `OB4_SHOTS` / `OB10B_SHOTS` screenshot cases).
- `tests/fb-sort-menu.spec.ts` (BASELINE: 4 passed, 0 skipped -> 4 passed, 0 skipped).
- `tests/popover-bounds.spec.ts` (BASELINE: 8 passed, 0 skipped -> 8 passed, 0 skipped).
- `tests/sidebar-context-menu.spec.ts` (BASELINE: 18 passed, 4 skipped -> 18 passed, 4 skipped on alone re-run; skipped: the 4 `SCM_SHOTS` screenshot cases).

## Pictures (SHOTS)
Saved under `node_modules/.cache/personal-word-beta/v7/PJ-5/` via `testInfo.outputPath(...)`:
1. **2560 x 1415 (light & dark)** -- `pj5-sort-menu-2560x1415-light.png`, `pj5-sort-menu-2560x1415-dark.png`. Starting state: Projects page with two seeded projects (Alpha, Beta). Action: click "Sort projects". Question: "Are all four groups (Sort by, Direction, Folders, Dates including Relative dates) visible without scrolling?" Answer: Yes, all four groups render whole with no scroll bar.
2. **1240 x 900 (light & dark)** -- `pj5-sort-menu-1240x900-light.png`, `pj5-sort-menu-1240x900-dark.png`. Starting state: Projects page with two seeded projects. Action: click "Sort projects". Question: "Are all four groups visible without scrolling at 1240 x 900?" Answer: Yes, all four groups including "Relative dates" fit inside the window without scrolling.
3. **1240 x 840 (light & dark)** -- `pj5-sort-menu-1240x840-light.png`, `pj5-sort-menu-1240x840-dark.png`. Starting state: Projects page with two seeded projects. Action: click "Sort projects". Question: "Does the open sort menu show all four groups cleanly at the default 1240 x 840 window?" Answer: Yes.
4. **862 x 682 (light & dark)** -- `pj5-sort-menu-862x682-light.png`, `pj5-sort-menu-862x682-dark.png`. Starting state: Projects page with two seeded projects. Action: click "Sort projects". Question: "Does the sort menu stay inside the 862 x 682 window without covering its own trigger button?" Answer: Yes; it sits below the "Edited" button and stays within the viewport bounds.
5. **850 x 600 (light & dark)** -- `pj5-sort-menu-850x600-light.png`, `pj5-sort-menu-850x600-dark.png`. Starting state: Projects page with two seeded projects. Action: click "Sort projects". Question: "Does the sort menu stay inside the minimum 850 x 600 viewport and scroll when needed?" Answer: Yes.

## Mac-only check
- In the built Mac app on Projects at 2560 x 1415 and 1240 x 900 (light and dark), open the Sort projects menu and confirm all four groups (Sort by, Direction, Folders, Dates including Relative dates) show without scrolling.
- Shrink the Mac window to ~862 x 682 and ~1100 x 500, open Sort projects, and confirm the menu stays inside the window without covering its button, scrolls smoothly on short windows, and Home/End scroll to the top and bottom rows.

## Document lines
Projects page: the sort menu is one popover with four groups, each with its current row checked: Sort by (Name, Edited, Added, Words, Sections, each custom column, Custom), Direction, Folders (On top, Mixed with projects) and Dates (Exact dates, Relative dates). It is not capped at 320 px: it is as tall as its rows, and scrolls only when the window is shorter.
