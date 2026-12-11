# CB-9 -- caret colour swatch edge in dark mode (T652, worker b5-cb9)

## What changed
- `src/styles.css`: the existing light rule `[data-setting] .swatch-chip { outline: 1px solid var(--line); }` is kept as it was. Two dark rules are added after it, one for `@media (prefers-color-scheme: dark)` with `:root:not([data-theme="light"])` and one for `:root[data-theme="dark"]`, each setting `outline: 1px solid var(--muted)`.
- Nothing else edited. No margin, padding, gap or height added; `src/layoutBudget.json` not touched.

## Chicago output lines
None (no export code touched).

## Fail-first
n/a: a colour edge. The before and after pictures are the evidence (see screenshots).

## Checks
- TSC (`npx tsc -b`, outside slot): exit 0. Log `node_modules/.cache/personal-word-beta/v6/CB-9-logs/tsc.log`.
- UNIT/BUDGET/GUARDS (`npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/designTokens.test.ts src/palette.test.ts`): 6 files, 61 tests passed. Log `node_modules/.cache/personal-word-beta/v6/CB-9-logs/unit.log`.
- E2E (`tests/my-appearance.spec.ts tests/appearance.spec.ts`) through `scripts/test-slot.sh` (slot 2, released status 0): 28 passed, 0 failed, 0 skipped. Log `node_modules/.cache/personal-word-beta/v6/CB-9-logs/e2e.log`. (The first attempt did not run: the `busy` call hit the team lock; the test run itself was rerun once.)

## Screenshots (SHOTS)
Not captured in this run. The card asks for Settings > Appearance > Caret colour > Custom with a near-black colour, light and dark, at 900 and 1280. No existing spec does that step, and no screenshot was saved. Needs a reviewer or owner look in the real app, or a follow-up spec.

## Repair (b5-repair, after b5-rev-d's rejection: SHOTS missing)
- Only the screenshots were missing; `src/styles.css` is not touched by the repair (the reviewer accepted the code change).
- A throwaway spec `tests/cb9-shots.spec.ts` (registered on T652 with `files add`) was run once and then deleted, so nothing new stays in `tests/`. Its text is kept for a re-run at `node_modules/.cache/personal-word-beta/v6/CB-9-logs/repair-shots/cb9-shots.spec.ts.txt`. What it does, at widths 900 and 1280 (height 900): new blank project; Settings > Appearance; Caret colour > Custom; `#111111` set through the hidden colour input (`fill`, which fires its `change` event); waits until the chip's background is `rgb(17, 17, 17)`. Then:
  - BEFORE (dark): `page.addStyleTag` forces the old rule `[data-setting] .swatch-chip { outline: 1px solid var(--line) !important; }`, asserts the chip outline equals `--line`, takes the pictures, removes the tag.
  - AFTER (dark): asserts the outline equals `--muted` and differs from the BEFORE colour; pictures.
  - AFTER (light): switches to light, asserts the outline equals `--line` (light rule unchanged); pictures.
  - Each picture set is a close crop of the chip (chip button box plus 48 px each side) and the Settings dialog as shown (the Appearance tab scrolled to "Caret and selection"), saved with `testInfo.outputPath(...)`.
- Run: E2E through `scripts/test-slot.sh "T652"` (slot 1, released status=0): `2 passed (1.3m)`. Log `node_modules/.cache/personal-word-beta/v6/CB-9-logs/repair-shots.log`. Measured outline colours (both widths identical):
  - before, dark: `rgb(64, 64, 70)` (`--line` in dark)
  - after, dark: `rgb(165, 165, 175)` (`--muted` in dark)
  - after, light: `rgb(220, 221, 226)` (`--line` in light, unchanged)
- What the pictures show: BEFORE dark, the near-black chip's edge is barely visible on the dark dialog; AFTER dark, a clear grey edge; AFTER light, unchanged thin light-grey edge around the near-black chip.

### Screenshots (SHOTS, replaces "Not captured" above)
Playwright's own copies are in `node_modules/.cache/personal-word-beta/v6/T652/cb9-shots-CB-9-near-black-caret-chip-edge-at-{900,1280}/CB-9-shots/` (emptied by the next run with that `--output`); kept copies, same names, in `node_modules/.cache/personal-word-beta/v6/CB-9-logs/repair-shots/`:
- `before-dark-chip-900.png`, `before-dark-appearance-900.png`
- `after-dark-chip-900.png`, `after-dark-appearance-900.png`
- `after-light-chip-900.png`, `after-light-appearance-900.png`
- `before-dark-chip-1280.png`, `before-dark-appearance-1280.png`
- `after-dark-chip-1280.png`, `after-dark-appearance-1280.png`
- `after-light-chip-1280.png`, `after-light-appearance-1280.png`
Chromium pictures only; the Mac app's WebKit look is the Mac-only check below.

## Mac-only check
Open Settings > Appearance > Caret colour > Custom, pick near-black, in dark mode: the chip edge should be a soft grey (`--muted`), not the dark `--line` colour. Say CLAIMED until confirmed in the app.

## Document lines
none
