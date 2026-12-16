# TB-6 -- Page setup's buttons have air

Task: T933 | Agent: `w1d-gemini-a` | Status: CLAIMED (Chromium and unit tests only; not checked in the built Mac app).

## What changed
- `src/toolbar/groups/setup.tsx`: replaced the single `<div className="toolbar-button-row cluster">` holding all three buttons with `<div className="stack">` holding `Insert page break` alone on the first line and `<div className="toolbar-button-row cluster gap-2">` holding `Ruler` and `Side ruler` side by side on the second line (default TB-D3). Button labels, `aria-pressed` states, and click handlers are unchanged.
- `tests/tb-page-setup-row.spec.ts`: new Playwright spec verifying the two-line layout, `--space-2` (8 px) separation between buttons and panel edges, unclipped button text clear of borders, button actions (`Ruler`, `Side ruler`, `Insert page break`), both direct-on-bar and inside-More layouts, and screenshots at 2560 x 1415, 1240 x 840, 862 x 682, and 850 x 600 (light/dark, Plain/Color).
- `src/editor/editor.css`: unchanged (existing `.writer .toolbar-button-row .toolbar-text-button { flex: 1 1 auto; white-space: nowrap; }` plus `.stack` and `.cluster.gap-2` primitives supply the whole layout without adding any spacing declarations).
- `tests/my-page-setup.spec.ts`: unchanged (passes as-is).

## Fail-first output
Run on the untouched tree (`scripts/test-slot.sh "TB-6-ff" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/tb-page-setup-row.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/TB-6-ff'`):

```text
  2) tests/tb-page-setup-row.spec.ts:136:3 › TB-6: Page setup buttons have air inside More at 862 x 682
    Error: gap between Insert page break and Ruler
    Expected: >= 7.5
    Received:    4

  3) tests/tb-page-setup-row.spec.ts:136:3 › TB-6: Page setup buttons have air inside More at 850 x 600
    Error: gap between Insert page break and Ruler
    Expected: >= 7.5
    Received:    4
  4 failed
test-slot: 16:01:02 slot 1 released (TB-6-ff) status=1
```

(Note: on the initial fail-first draft, 1280 x 800 and 1240 x 840 looked only on the bar when `Page setup` had already folded into More; after the fix, `openPageSetup` was updated to handle bar vs. More explicitly and test both `2560 x 1415` on the bar and `862 x 682` / `850 x 600` inside More.)

## Check outputs

### 1. TSC
Command: `npx tsc -b`
```text
Command exited with code 0. (no output)
```

### 2. Test type-check (WORKER-BRIEF.md)
Command: `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/tb-page-setup-row.spec.ts`
```text
Command exited with code 0. (no output)
```

### 3. BUDGET
Command: `npm test -- src/layoutPrimitives.test.ts`
```text
 ✓ src/layoutPrimitives.test.ts (3 tests) 186ms
   ✓ layout primitives guard (3)
     ✓ (a) hand-written spacing per CSS file equals src/layoutBudget.json 125ms
     ✓ (b) every z-index of 10 or more is a --layer-* token 56ms
     ✓ (c) layout.css takes sizes from tokens only 2ms

 Test Files  1 passed (1)
      Tests  3 passed (3)
```

### 4. E2E
Command: `scripts/test-slot.sh "TB-6" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/tb-page-setup-row.spec.ts tests/my-page-setup.spec.ts tests/my-page-setup-undo.spec.ts tests/hs8-page-numbers.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/TB-6'`
```text
Running 12 tests using 3 workers
  ✓   2 … Page setup: page numbers toggle and Top centre position persist (3.8s)
  ✓   1 …1 › six papers and four-side margins shared by screen and export (4.7s)
  ✓   5 …:99:1 › the Page margins menu sets all four sides and links them (2.8s)
  ✓   4 …s sit on two lines with air at 1280 x 800 and keep their actions (3.6s)
  ✓   6 …:1 › TB-6: Page setup buttons have air on the bar at 2560 x 1415 (2.2s)
  ✓   3 … toggle, position and a typed header text each undo as one step (10.4s)
  ✓   7 …8:3 › TB-6: Page setup buttons have air inside More at 862 x 682 (2.2s)
  ✓   9 …8:3 › TB-6: Page setup buttons have air inside More at 850 x 600 (2.7s)
  ✓   8 …ndo after switching projects never writes into the other project (6.1s)
  ✓  11 … Different first page checkbox or the Position control undoes it (2.3s)
  ✓  12 …d+Z inside the Page header text field stays the field's own undo (1.7s)
  ✓  10 …creenshots at 2560, 1240, 862 and 850 (light/dark, Plain/Color) (16.0s)
  12 passed (35.3s)
test-slot: 16:13:27 slot 2 released (TB-6) status=0
```

Counts vs `BASELINE.md`:
- `tests/hs8-page-numbers.spec.ts`: 1 passed, 0 skipped (baseline: 1 passed, 0 skipped)
  - Executed: `Page setup: page numbers toggle and Top centre position persist`
- `tests/my-page-setup.spec.ts`: 2 passed, 0 skipped (baseline: 2 passed, 0 skipped)
  - Executed: `six papers and four-side margins shared by screen and export`; `the Page margins menu sets all four sides and links them`
- `tests/my-page-setup-undo.spec.ts`: 4 passed, 0 skipped (baseline: 4 passed, 0 skipped)
  - Executed: `Page numbers toggle, position and a typed header text each undo as one step`; `undo after switching projects never writes into the other project`; `toggling Page numbers or Different first page checkbox or the Position control undoes it`; `Cmd+Z inside the Page header text field stays the field's own undo`
- `tests/tb-page-setup-row.spec.ts` (new): 5 passed, 0 skipped
  - Executed:
    1. `TB-6: Page setup buttons sit on two lines with air at 1280 x 800 and keep their actions`
    2. `TB-6: Page setup buttons have air on the bar at 2560 x 1415`
    3. `TB-6: Page setup buttons have air inside More at 862 x 682`
    4. `TB-6: Page setup buttons have air inside More at 850 x 600`
    5. `TB-6: Page setup screenshots at 2560, 1240, 862 and 850 (light/dark, Plain/Color)`

## Pictures (SHOTS)
Saved under `node_modules/.cache/personal-word-beta/v7/TB-6/tb-page-setup-row-TB-6-Pag-669be-850-light-dark-Plain-Color-/`.
Question answered by every picture: Does "Insert page break" sit on its own line above "Ruler" and "Side ruler" with at least 8 px (`--space-2`) air between the buttons and from the panel edges, and with no button label touching its border? (Yes in all inspected shots.)

- **2560 x 1415** (starting state: new blank project "Page setup shots", Page setup button directly on the formatting bar; action: click Page setup, wait for open transition):
  - `tb6-page-setup-2560x1415-plain-light.png` (Plain, light)
  - `tb6-page-setup-2560x1415-plain-dark.png` (Plain, dark)
  - `tb6-page-setup-2560x1415-color-light.png` (Color, light)
  - `tb6-page-setup-2560x1415-color-dark.png` (Color, dark)
- **1240 x 840** (starting state: same project with sidebar open so Page setup folds into More; action: open More formatting, click Page setup, scroll Ruler into view):
  - `tb6-page-setup-1240x840-plain-light.png` (Plain, light)
  - `tb6-page-setup-1240x840-plain-dark.png` (Plain, dark)
  - `tb6-page-setup-1240x840-color-light.png` (Color, light)
  - `tb6-page-setup-1240x840-color-dark.png` (Color, dark)
- **862 x 682** (starting state: same project, sidebar tucked, Page setup inside More; action: open More formatting, click Page setup, scroll Ruler into view):
  - `tb6-page-setup-862x682-plain-light.png` (Plain, light)
  - `tb6-page-setup-862x682-plain-dark.png` (Plain, dark)
  - `tb6-page-setup-862x682-color-light.png` (Color, light)
  - `tb6-page-setup-862x682-color-dark.png` (Color, dark)
- **850 x 600** (starting state: same project at minimum supported window, sidebar tucked, Page setup inside More; action: open More formatting, click Page setup, scroll Ruler into view):
  - `tb6-page-setup-850x600-plain-light.png` (Plain, light)
  - `tb6-page-setup-850x600-plain-dark.png` (Plain, dark)
  - `tb6-page-setup-850x600-color-light.png` (Color, light)
  - `tb6-page-setup-850x600-color-dark.png` (Color, dark)

## Mac-only check
- In the built Mac app, open Page setup on the bar (wide window) and inside More (narrow window, e.g., 862 x 682 and 850 x 600) in light and dark, Plain and Color: confirm "Insert page break" sits on its own line above "Ruler" and "Side ruler" with clear 8 px gaps and unclipped labels in both System font and Futura.

## Document lines
None requested by TB-6.
