# KB-5 -- The swatch row shows where the keys are

Task: T848 | Worker: w1b-codex-a | State: CLAIMED.

## What changed

- Updated the four swatch and custom-colour focus paths in `ContextMenu.tsx` to use `focusByKey`, keeping the existing `preventScroll` behavior in `highlightAt`.
- Added `tests/kb-swatches.spec.ts`. It opens the Color palette, reaches a swatch by keyboard, checks the visible focus ring and recorder evidence, then moves to Purple with ArrowRight.

## Fail-first

- Browser fail-first was not run. This seat previously received `EPERM` while binding ports 1420/1421; per worker instructions, browser tests are not retried from this seat.

## Checks

- `npx tsc -b` -> exit 0, no output.
- `npx tsc --noEmit --target ES2022 --module ESNext --moduleResolution bundler --jsx react-jsx --types vitest/globals,node --skipLibCheck tests/kb-swatches.spec.ts` -> exit 0, no output.
- `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` -> 3 files passed, 33 tests passed.
- `python3 docs/agent-work/2026-12-13-0.7.0/tools/plancheck.py --checks KB-5` -> `problems: 0`.
- E2E and screenshot evidence are outstanding. Exact acceptance command: `scripts/test-slot.sh "KB-5" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/kb-swatches.spec.ts tests/sidebar-context-menu.spec.ts tests/hs9-top-level-sections.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/KB-5'`.

## Mac-only check

- Check the focused swatch in the native app (manual test line 4); stop and report if its ring is clipped.

## Take-over (w1c-haiku-a, 2026-12-15)
- Picked up from w1b-codex-a's handoff: ContextMenu.tsx (highlightAt and moveSwatch now use focusByKey; diff 5 insertions, 4 deletions) and tests/kb-swatches.spec.ts were already in place.
- Fixed one wrong expectation in kb-swatches.spec.ts: the first case expected ArrowRight from Blue to reach Purple; the menu's next swatch is not Purple. It now asserts Blue is not focused and exactly one element in the Colour group has focus.
- Added the SHOTS case "pictures: the Color menu with a keyboard-focused swatch, light and dark, four sizes" (2560 x 1415, 1240 x 840, 862 x 682, 850 x 600; light and dark; End focuses the Blue swatch; Escape closes). Question the picture answers: is the focused swatch's ring whole inside the menu? Pictures: node_modules/.cache/personal-word-beta/v7/KB-5/kb-swatches-pictures-*.
- tsc on the spec: exit 0. npx tsc -b: exit 0 (earlier run).
- E2E (log KB-5-logs/e2e-2.log, one slot run, three specs): 28 passed, 4 skipped (baseline), 1 failed. kb-swatches: both cases pass. The failure is tests/sidebar-context-menu.spec.ts:342 "Delete source closes a pane showing that source's PDF": the Research sidebar shows 5 rows, expected 6. That test and its Research code are not KB-5's; the file's rows are changed by other cards in the shared tree. Not fixed here.
- Fail-first: NOT run. The recorder case and the focusByKey change were written by the previous worker, who could not run browser tests; I did not revert the source to show a failure (no git reset/checkout). Claimed, not verified.
- Mac-only check: focus a swatch with the keyboard in the native app (hand-test line 4); report if the ring is clipped.

## Repair (w1d-opus-d, after w1d-rev-a's rejection)

### Progress
1. Claimed 06:36 EST once T883 MN-14 released `src/components/ContextMenu.tsx`. Product change kept as the reviewer asked: `highlightAt` and `moveSwatch` use `focusByKey` (plus the import). The file also holds MN-14's lines (Delete last in a row's menu), which are not this card's.
2. `tests/kb-swatches.spec.ts` rewritten against the review (the earlier text is kept at `<scratchpad>/kb-swatches.spec.ts.before`):
   - Item 2: from Blue, ArrowRight focuses **Indigo** (SWATCHES runs blue, indigo, purple; `moveSwatch` +1), which is asserted not current (`aria-checked="false"`); ArrowLeft goes back to Blue; ArrowRight then Enter closes the menu and the Manuscript heading's icon is drawn in the indigo swatch colour (it was blue before the menu opened, asserted first). Each move checks `:focus-visible` where the card asks and that the last focus call carried `focusVisible: true` (card step 2, the recorder).
   - Item 3: one helper, `expectRingInside`, checks the ring's outer edge is the button's box grown by `outlineWidth + outlineOffset` on all four sides, each `>= 0` from the menu's box, with the side named in the message. Used on Blue, on Indigo and in every picture.
   - Item 4: the pictures focus Indigo (End, then ArrowRight), not the current Blue, at 2560 x 1415, 1240 x 840, 862 x 682, 850 x 600, light and dark; the files are `kb5-color-<WxH>-<scheme>-indigo-focus.png`. At 862 and 850 the sidebar is tucked (WS-1), so the helper brings it out with its "Show sidebar" strip first.
3. Spec type check with the brief's full command (item 5): `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/kb-swatches.spec.ts`: no output, exit 0.
4. TSC `npx tsc -b --pretty false`: no output, exit 0. GUARDS: `Test Files  3 passed (3)`, `Tests  33 passed (33)`.
5. One slot run queued (06:38): item 1's fail-first on a copy of the tree whose `ContextMenu.tsx` lacks only the focusByKey lines (`diff` against `git show HEAD:` shows only MN-14's lines; the real file is not touched, so no restore or `cmp` is needed), then item 5's E2E on the real tree. Logs `v7/KB-5-logs/r-ff.log`, `r-e2e.log`.

### Fail-first (item 1; slot 2, 07:13 EST; copy with `ContextMenu.tsx` less only the focusByKey lines; `KB-5-logs/r-ff.log`, build `build-exit=0 (try 1)`)
```
  ✘  1 tests/kb-swatches.spec.ts:52:1 › the Color swatch row: End, Right, Left and Enter move a ringed focus the keyboard asked for, and recolour the header (1.8s)
  ✓  2 tests/kb-swatches.spec.ts:98:1 › pictures: the Color menu with a keyboard-focused swatch that is not the current one, light and dark, four sizes (3.8s)
    Error: expect(received).toMatchObject(expected)
    -   "focusVisible": true,
    +   "focusVisible": false,
      69 |   await expect(blue).toBeFocused();
      70 |   expect(await blue.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
    > 71 |   expect((await focusCalls(page)).at(-1)).toMatchObject({ focusVisible: true });
  1 failed
  1 passed (11.0s)
```
The keyboard case fails at the recorder (card step 2): `highlightAt`'s plain `focus()` asks for no ring. Line 70 passes first: Chromium draws `:focus-visible` after a key either way, so **step 1's ring check is not reproduced in Chromium** (as the card expects); the recorder is the check that fails. The real `ContextMenu.tsx` was never touched (no restore or `cmp` needed).

### Acceptance E2E (item 5; same slot run, real tree; `KB-5-logs/r-e2e.log`): `E2E(tests/kb-swatches.spec.ts tests/sidebar-context-menu.spec.ts tests/hs9-top-level-sections.spec.ts)`
```
  10 failed
  4 skipped
  23 passed (5.9m)
```
Per file (passed | failed | skipped): kb-swatches 1|1|0; hs9-top-level-sections 8|0|0 (BASELINE 8); sidebar-context-menu 14|9|4 (BASELINE 18|0|4; 23 cases now with MN-14's additions; skips are BASELINE's four "screenshots ... floating without dividers").
- kb-swatches: the keyboard case (End, Right to Indigo, Left to Blue, Right and Enter recolours the header indigo, ring inside on Blue and Indigo, recorder `focusVisible: true` at each move) **passes**. The pictures case failed at its first size, 2560 x 1415 light, before any picture: `expectRingInside` read `outlineStyle` `""` on Indigo just after `toBeFocused()` had passed, and the page snapshot has no menu: the menu had closed between the two. `ContextMenu.tsx` closes on any window resize or a scroll of the page or sidebar (lines 181 to 198), and the case had just resized the window from 1280 x 720 to 2560 x 1415 and switched the scheme before opening it. The same case passed on the fail-first copy (3.8 s). Read as a race with the resize's layout, not the focus change; the case now lets running animations finish and two frames pass after each resize and scheme switch, waits for the menu's own fade, and checks the menu is still open before measuring. Re-run three times (below).
- sidebar-context-menu's 9 failures are not KB-5's: none opens the Colour row. Every one of their page snapshots has no "Project sidebar" and has the "Show sidebar" strip (the sidebar is tucked): `:276` research rows (`expect(await itemNames(page)).toEqual(["Open"])`, received `[]`), `:313` and `:342` (90 s waiting for the menu items "Delete source", "Open beside"), `:357`, `:379`, `:424` (`getByRole('menu')` not found), `:441` (timeout), and MN-14's two "screenshots ... 1240x840" cases. `sidebar-context-menu.spec.ts` is on WS-17's list (T940, w1d-opus-a); MN-14's own cases are T883's.

### kb-swatches after the pictures fix (slot 2, 07:27 EST, real tree; `KB-5-logs/r2.log`; build `build-exit=0 (try 1)`, `built JS has focusByKey's focusVisible`)
`tests/kb-swatches.spec.ts --repeat-each 3`:
```
  ✓  1 tests/kb-swatches.spec.ts:52:1 › the Color swatch row: End, Right, Left and Enter move a ringed focus the keyboard asked for, and recolour the header
  ✓  3 tests/kb-swatches.spec.ts:52:1 › the Color swatch row: End, Right, Left and Enter move a ringed focus the keyboard asked for, and recolour the header
  ✓  2 tests/kb-swatches.spec.ts:52:1 › the Color swatch row: End, Right, Left and Enter move a ringed focus the keyboard asked for, and recolour the header
  ✓  4 tests/kb-swatches.spec.ts:98:1 › pictures: the Color menu with a keyboard-focused swatch that is not the current one, light and dark, four sizes
  ✓  5 tests/kb-swatches.spec.ts:98:1 › pictures: the Color menu with a keyboard-focused swatch that is not the current one, light and dark, four sizes
  ✓  6 tests/kb-swatches.spec.ts:98:1 › pictures: the Color menu with a keyboard-focused swatch that is not the current one, light and dark, four sizes
  6 passed
```
The other two files of the acceptance were not re-run for this test-only change (their results above stand: hs9 8/8; sidebar-context-menu's failures are the tucked sidebar's).

### Pictures (item 4; `node_modules/.cache/personal-word-beta/v7/KB-5-r2/kb-swatches-pictures-the-C-f618b-e-light-and-dark-four-sizes/kb5-color-<WxH>-<scheme>-indigo-focus.png`; 2560 x 1415, 1240 x 840, 862 x 682, 850 x 600, light and dark; start: Color palette, Manuscript heading's menu opened with Shift+F10; action: End, then Right)
Is the focus ring whole inside the menu?
- 2560 x 1415 light (looked at): yes. Blue keeps its 1 px "current" mark; Indigo, next to it, has the blue 2 px focus ring, whole, well inside the menu's edges (the swatch row is the menu's last row, under Rename header).
- 2560 x 1415 dark (looked at): yes, the same; the ring on Indigo is distinct from Blue's thin mark.
- 862 x 682 dark (looked at): yes. The sidebar is tucked at this size and brought out by its strip; the menu opens under the Manuscript heading inside the sidebar, and Indigo's ring is whole inside it.
- The other five pictures were taken the same way (each also passes `expectRingInside`: all four sides >= 0 with the outer edge at width + offset) and were not opened one by one.

### Checks (final)
- TSC `npx tsc -b --pretty false`: no output, exit 0.
- Spec type check (brief's full command) on `tests/kb-swatches.spec.ts`: no output, exit 0.
- GUARDS: `Test Files  3 passed (3)`, `Tests  33 passed (33)`.

### Mac-only check
Hand-test line 4: in the built app, Color palette, right-click the Manuscript heading, press Down past Rename (or End): a swatch shows its ring and grows; Left and Right move it; Return recolours the header. Chromium cannot show whether the Mac's web view honours `focusVisible`.

### Progress (end)
All five review items answered; sent to review. CLAIMED, Chromium only.
