# TB-9 — The font menu's last visible row is whole (investigate)

Status: **CLAIMED**

## Investigation & root cause
- Reproduced in Chromium at both `1280 x 800` and `862 x 500` by seeding `folio.recentFonts` with 4 fonts (`Arial`, `Georgia`, `Verdana`, `Helvetica`) so the Font family menu overflows its 320 px cap (`scrollHeight: 396`, `clientHeight: 318`), and setting the selection's font to `Courier New` (the last row in the list, not in Recent).
- On the untouched tree, `Courier New` opened with `scrollTop = 70` and `rowBottom = 432.5` against the menu's visible bottom `visBottom = 428.5` (clipped by 4 px).
- **Root cause**: When `Popover` opens, `staggerIn(items)` (`src/components/Popover.tsx:327`) animates each row from `transform: translateY(-4px)` to `translateY(0)`. `Dropdown.tsx`'s `useEffect` called `row.scrollIntoView({ block: "nearest" })` while that transform was active. Because `scrollIntoView` (and `getBoundingClientRect()`) uses the transformed visual box (shifted 4 px upward), it stopped at `scrollTop = 70` instead of `74`; once `staggerIn` finished and `translateY` returned to `0`, the checked row dropped 4 px past the menu's bottom edge.

## What changed
- `src/components/Dropdown.tsx`:
  - Replaced the `scrollIntoView({ block: "nearest" })` call in the `[open, highlight]` effect with transform-immune layout offset alignment (`row.offsetTop` / `row.offsetHeight` against `box.scrollTop` / `box.clientHeight`), run both immediately and on `requestAnimationFrame` (so it also respects `Popover`'s settled `max-height`).
  - No other file changed. Non-overflowing dropdowns (zoom, paragraph style, Projects sort) are completely unaffected (`rowBottom <= box.clientHeight` is a no-op).
- `tests/tb-font-menu.spec.ts` (new):
  - 3 tests: `1280 x 800` and `862 x 500` checked-low-row containment assertions (`rowTop >= visTop`, `rowBottom <= visBottom`), plus `2560 x 1415` light/dark screenshots.

## Fail-first evidence
Log: `node_modules/.cache/personal-word-beta/v7/TB-9-logs/fail-first.log`
Ran `tests/tb-font-menu.spec.ts` on the untouched tree (`TB-9-ff`):
```text
TB9_MEASURE 1280x800: text="Courier New" scrollH=396 clientH=318 scrollTop=70 vis=[110.5,428.5] row=[400.5,432.5]
TB9_MEASURE 862x500: text="Courier New" scrollH=396 clientH=318 scrollTop=70 vis=[110.5,428.5] row=[400.5,432.5]
Error: row bottom 432.5 <= menu visBottom 428.5
Expected: <= 429
Received:    432.5
2 failed, 1 passed (10.0s)
```

## Checks run
- **TSC**: `npx tsc -b` -> exit 0 (0 errors).
- **Spec type-check**: `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/tb-font-menu.spec.ts` -> exit 0 (0 errors).
- **BUDGET + GUARDS + RATCHET**: `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/fileSize.test.ts` -> 5 test files passed, 38 tests passed (0 failed, 0 skipped).
- **E2E (final build, log: `node_modules/.cache/personal-word-beta/v7/TB-9-logs/e2e.log`)**:
  `scripts/test-slot.sh "TB-9" -- bash -c 'mkdir -p node_modules/.cache/personal-word-beta/v7/TB-9-logs && npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/tb-font-menu.spec.ts tests/w9-font-menu.spec.ts tests/of6-recent-fonts.spec.ts tests/hs11-font-focus.spec.ts tests/t10-dropdown-label.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/TB-9 | tee node_modules/.cache/personal-word-beta/v7/TB-9-logs/e2e.log; exit ${PIPESTATUS[0]}'`
  ```text
  TB9_MEASURE 1280x800: text="Courier New" scrollH=396 clientH=318 scrollTop=74 vis=[110.5,428.5] row=[396.5,428.5]
  TB9_MEASURE 862x500: text="Courier New" scrollH=396 clientH=318 scrollTop=74 vis=[110.5,428.5] row=[396.5,428.5]
  33 passed (37.6s)
  ```
  Per-file counts (0 skipped, matching BASELINE):
  - `tests/tb-font-menu.spec.ts` (new): 3 passed, 0 skipped:
    1. `TB-9: checked low row lies whole inside the font menu at 1280 x 800`
    2. `TB-9: checked low row lies whole inside the font menu at 862 x 500`
    3. `TB-9 shots: font menu open on a low row at 2560 x 1415, light and dark`
  - `tests/w9-font-menu.spec.ts`: 1 passed, 0 skipped (BASELINE: 0 skipped).
  - `tests/of6-recent-fonts.spec.ts`: 9 passed, 0 skipped (BASELINE: 0 skipped).
  - `tests/hs11-font-focus.spec.ts`: 16 passed, 0 skipped (BASELINE: 0 skipped).
  - `tests/t10-dropdown-label.spec.ts`: 4 passed, 0 skipped (BASELINE: 0 skipped).

## Pictures inspected
Saved under `node_modules/.cache/personal-word-beta/v7/TB-9/tb-font-menu-TB-9-shots-fo-0ef94--2560-x-1415-light-and-dark/`:
1. `tb9-font-menu-2560x1415-light.png` (`2560 x 1415`, light): Selection formatted in `Courier New` (last row of overflowing Font family list); opened Font family dropdown. Question: Is the checked low row (`Courier New`) drawn whole at the bottom edge of the menu? **Yes** — `✓ Courier New` sits whole inside the menu's lower edge (`row=[396.5, 428.5]`, `vis=[110.5, 428.5]`).
2. `tb9-font-menu-2560x1415-dark.png` (`2560 x 1415`, dark): Same action in dark mode. **Yes** — `✓ Courier New` sits whole inside the menu's lower edge.

## Mac-only check
WebKit / Tauri desktop rendering with the full macOS system font list (many more rows than Chromium preview) was not run here; verify hand-test line 9 ("Choose a font far down the list, open the font menu: the checked row is whole at the menu's lower edge") in the built Mac app.

## Document lines
- Opening a scrolling `Dropdown` aligns the highlighted/checked row using layout offsets (`offsetTop`/`offsetHeight`) after `Popover`'s height cap settles, so `staggerIn`'s entry transform cannot leave the checked row clipped at the menu's lower edge.
