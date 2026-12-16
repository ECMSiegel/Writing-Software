# ST-7 -- Settings controls: one dropdown width, segmented controls one control tall

Task: T954 | Agent: `w1d-gemini-a` | Status: CLAIMED (Chromium and unit tests only; not checked in the built Mac app).

## What changed
- `src/research/research.css`: added `.project-settings .segmented` to the existing `--control-height` selector list (`box-sizing: border-box; min-height: var(--control-height); padding-block: 0;`). No new declaration added; layout budget unchanged.
- `src/settings/settings-page.css`: added flex sizing for colour rows (`ColourField`) so the wrapper keeps `flex: 0 1 auto` and its `.dropdown` keeps `flex: 0 0 300px`, matching every other Settings dropdown while keeping the Custom swatch beside it on the same line within the 700 px form. No counted spacing declaration added; `settings-page.css` stays at 0 in `src/layoutBudget.json`.
- `tests/st-control-sizes.spec.ts`: new Playwright spec (4 cases) verifying 300 px width on every Appearance `.settings-field .dropdown-button` except Interface font (260 px), Custom swatch placement beside the 300 px dropdown at 1440 x 900, 862 x 682 and 850 x 600, 32 px height on every `.segmented` matching `.settings-button`, and screenshots at 2560 x 1415, 1240 x 840, 862 x 682 and 850 x 600 (Appearance screens 1 to 3, light/dark, Plain/Color).
- `tests/appearance.spec.ts` and `tests/my-surface.spec.ts`: unchanged (no spec asserted the old 84 px colour dropdown width; both pass as-is).

## Fail-first output
Run on the untouched tree (`scripts/test-slot.sh "ST-7-ff" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/st-control-sizes.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/ST-7-ff'`):

```text
  1) tests/st-control-sizes.spec.ts:15:1 › ST-7: Appearance dropdowns are 300 px (Interface font 260 px), Custom swatch sits beside, and segmented controls are 32 px tall
    Error: Caret colour is 300 px
    Expected: <= 1
    Received:    216

  2) tests/st-control-sizes.spec.ts:78:3 › ST-7: 300 px colour dropdown and Custom swatch fit on one line at 862 x 682
    Error: Selection colour dropdown is 300 px
    Expected: <= 1
    Received:    213.203125

  3) tests/st-control-sizes.spec.ts:78:3 › ST-7: 300 px colour dropdown and Custom swatch fit on one line at 850 x 600
    Error: Selection colour dropdown is 300 px
    Expected: <= 1
    Received:    213.203125

  3 failed
  1 passed (34.2s)
test-slot: 16:48:02 slot 2 released (ST-7-ff) status=1
```

## Check outputs

### 1. TSC
Command: `npx tsc -b`
```text
Command exited with code 0. (no output)
```

### 2. Test type-check (WORKER-BRIEF.md)
Command: `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/st-control-sizes.spec.ts`
```text
Command exited with code 0. (no output)
```

### 3. BUDGET and GUARDS
Command: `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`
```text
 ✓ src/layoutPrimitives.test.ts (3 tests) 267ms
 ✓ src/testEvidence.test.ts (1 test) 413ms
 ✓ src/nativeControls.test.ts (1 test) 467ms
 ✓ src/productName.test.ts (31 tests) 453ms

 Test Files  4 passed (4)
      Tests  36 passed (36)
```

### 4. E2E
Command: `scripts/test-slot.sh "ST-7" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/st-control-sizes.spec.ts tests/my-surface.spec.ts tests/appearance.spec.ts tests/my-settings-rows.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/ST-7'`
```text
  9 skipped
  64 passed (2.6m)
test-slot: 17:08:38 slot 2 released (ST-7) status=0
```

Counts vs `BASELINE.md`:
- `tests/appearance.spec.ts`: 21 passed, 0 skipped (baseline: 21 passed, 0 skipped)
- `tests/my-settings-rows.spec.ts`: 27 passed, 3 skipped (baseline: 27 passed, 3 skipped)
- `tests/my-surface.spec.ts`: 12 passed, 6 skipped (baseline: 12 passed, 6 skipped)
- `tests/st-control-sizes.spec.ts` (new): 4 passed, 0 skipped
  - Executed:
    1. `ST-7: Appearance dropdowns are 300 px (Interface font 260 px), Custom swatch sits beside, and segmented controls are 32 px tall`
    2. `ST-7: 300 px colour dropdown and Custom swatch fit on one line at 862 x 682`
    3. `ST-7: 300 px colour dropdown and Custom swatch fit on one line at 850 x 600`
    4. `ST-7 shots: Appearance all three screens at 2560, 1240, 862 and 850 (light/dark, Plain/Color)`

## Pictures (SHOTS)
Saved under `node_modules/.cache/personal-word-beta/v7/ST-7/st-control-sizes-ST-7-shot-6acde-850-light-dark-Plain-Color-/`.
Question for every picture: Does every Appearance dropdown except Interface font (260 px beside Add font...) share the 300 px width (including Selection, Accent, Page and Desk colour), and are the Appearance and Palette segmented controls 32 px tall matching the adjacent buttons? (Yes in all inspected shots.)

- **2560 x 1415** (starting state: new project "ST-7 shots", Settings > Appearance; action: capture top, middle, and bottom scroll positions in Plain/Color and light/dark):
  - `st7-2560-appearance-{1,2,3}-{plain,color}-{light,dark}.png` (12 shots; inspected `appearance-1-plain-light` and `appearance-3-color-dark`: Appearance and Palette segmented controls match `Save this look...` / `Load a look...` at 32 px; Interface font stays 260 px beside `Add font...`; Selection, Accent, Page, Desk colour, Interface text size and Interface density all align cleanly at 300 px).
- **1240 x 840** (same starting state and action):
  - `st7-1240-appearance-{1,2,3}-{plain,color}-{light,dark}.png` (12 shots; inspected `appearance-3-plain-light`: all colour and interface dropdowns share one exact 300 px width and right edge).
- **862 x 682** (same starting state and action):
  - `st7-862-appearance-{1,2,3}-{plain,color}-{light,dark}.png` (12 shots; Custom swatch placement verified in test at 862 x 682).
- **850 x 600** (same starting state and action, minimum supported window):
  - `st7-850-appearance-{1,2,3}-{plain,color}-{light,dark}.png` (12 shots; inspected `appearance-1-color-dark`: segmented controls match button height at 32 px, Interface font stays 260 px beside `Add font...`, Look dropdown 300 px, no wrapping or clipping).

## Mac-only check
- In the built Mac app, open Settings > Appearance (light and dark, Plain and Color): confirm Appearance and Palette segmented controls match the height of Save this look... / Load a look... (32 px), confirm Caret colour, Selection colour, Accent colour, Page colour and Desk colour match the 300 px width of Look and Interface text size, and choose Custom on Selection colour at 862 x 682 to confirm the colour swatch sits beside the 300 px dropdown on one line.

## Document lines
None requested by ST-7.
