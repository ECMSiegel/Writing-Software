# CB-7 (T599) -- a long dropdown opens downward when 320 px fit below it

## What changed
- `src/components/Popover.tsx`: new exported `cappedHeight(natural, cssMaxHeight)` (the smaller of the two; a non-number cap is ignored). `measure()` reads `getComputedStyle(popup).maxHeight` once (after the inline max-height is cleared) and passes `cappedHeight(...)` as `popupHeight` to both `placePopover` calls. The later height clamp reuses the same value. `placePopover` has no new parameter.
- `src/components/Popover.test.ts`: three cases (capped 600/320 with room for 320 below opens down; the same menu without the cap flips up, the old behaviour; no stylesheet cap keeps natural height and still flips).

## Card says / code says
Card step 1 expects a placePopover-only unit test that fails today. Code: placePopover takes only the height it is given, so a test calling it with 320 passes on the old code too. The cap logic lives in the caller, so I put it in the exported helper `cappedHeight` and tested that.

## Fail-first
Old Popover.tsx copied (from HEAD) to a scratch file and the new test run against it:
```
x uses its capped height, so it opens downward when 320 px fit below -- TypeError: cappedHeight is not a function
x a menu with no stylesheet cap keeps its natural height ... -- TypeError: cappedHeight is not a function
```
(the scratch files were removed again). The "without the cap ... flips up" case passes on both, showing the old result.

## Checks
- tsc -b: no errors. UNIT `src/components/Popover.test.ts`: 15 pass.
- E2E `tests/popover-bounds.spec.ts tests/fp-export-popover.spec.ts` (slot 1): 22 passed. Log node_modules/.cache/personal-word-beta/v6/CB-7-logs/e2e.log.
- GUARDS (nativeControls, testEvidence, productName): 33 pass.
- No CSS changed. Screenshots: see "Repair" below (which way a long list opens is a visible change).
## Mac-only check
In the Mac app, open a long dropdown (a list over 320 px tall, e.g. the typeface list) from a button with about 330-400 px of window below it: it should open downward, not upward.
## Document lines
None.

## Repair (b6-repair, Opus, 2026-12-11)
Rejected once by b6-rev-d: (1) a visible change with no screenshots and no browser check of a real capped Dropdown; (2) the unit comment said "Window 900 high" for a 940 px viewport.
- `tests/popover-bounds.spec.ts`: new case "a long capped Dropdown opens downward when 320 px fit below it", run at window widths 900, 1280 and 1600. It opens the research aside, enters a source, and uses the real Source type Dropdown (`.dropdown-menu.dropdown-capped`, 12 kinds; its list is 360 px, taller than the 320 px cap). The window height is set so that 350 px (checked: 330 to 400) lie below the button and more lies above it (button at y 479 in a research aside that starts at y 32). In light and in dark it asserts: the list is taller than 320 px; no `popover-up` class; the menu's top is at or below the button's bottom; the menu's bottom is inside the window. Then a screenshot through `testInfo.outputPath`.
- `src/components/Popover.test.ts`: the comment now reads "Window 940 high; the trigger (500 to 530) leaves 410 px below and 500 above."
- Fail-first for the new case: a scratch copy of the build inputs outside the tree (`/private/tmp/claude-502/s/133683773634/scratchpad/b6-repair/cb7failfirst`, `node_modules` linked) with `src/components/Popover.tsx` as in HEAD (before CB-7), built into slot 2 by `scripts/test-slot.sh` and served; only the new case run (`-g "long capped Dropdown"`). No shared file was edited. Log `node_modules/.cache/personal-word-beta/v6/CB-7-logs/repair-failfirst.log`:
  ```
  ✘  1 tests/popover-bounds.spec.ts:242:3 › a long capped Dropdown opens downward when 320 px fit below it (900 px) (3.1s)
  ✘  2 tests/popover-bounds.spec.ts:242:3 › a long capped Dropdown opens downward when 320 px fit below it (1280 px) (3.9s)
  ✘  3 tests/popover-bounds.spec.ts:242:3 › a long capped Dropdown opens downward when 320 px fit below it (1600 px) (3.3s)
    Error: expect(received).toBe(expected) // Object.is equality
    Expected: false
    Received: true        (the `popover-up` check: the old code opened the list upward)
  3 failed
  ```
- Checks: E2E(`tests/popover-bounds.spec.ts tests/fp-export-popover.spec.ts`) through `scripts/test-slot.sh` (slot 2): 25 passed, none skipped, none failed (log `node_modules/.cache/personal-word-beta/v6/CB-7-logs/repair-e2e.log`; the three new cases are tests 13, 16 and 19). TSC `npx tsc -b`: exit 0, no output. UNIT(`src/components/Popover.test.ts`) and GUARDS (`src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`): 4 files, 48 tests pass (`CB-7-logs/repair-unit.log`).
- Screenshots (open Source type list, opening downward), under `node_modules/.cache/personal-word-beta/v6/CB-7/`:
  - `popover-bounds-a-long-capp-7359e-320-px-fit-below-it-900-px-/cb7-dropdown-down-900-light.png`, `.../cb7-dropdown-down-900-dark.png`
  - `popover-bounds-a-long-capp-a3b6b-20-px-fit-below-it-1280-px-/cb7-dropdown-down-1280-light.png`, `.../cb7-dropdown-down-1280-dark.png`
  - `popover-bounds-a-long-capp-167f7-20-px-fit-below-it-1600-px-/cb7-dropdown-down-1600-light.png`, `.../cb7-dropdown-down-1600-dark.png`
  Read 900 dark and 1600 light: the list opens under "Source type", Book to Media visible, the rest scrolls, the bottom edge sits inside the window. In the dark shots the list shows the keyboard focus ring (the second opening follows an Escape key press, so focus is keyboard-visible); this is the app's existing focus style, not new.
