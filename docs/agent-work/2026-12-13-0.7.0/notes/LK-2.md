# LK-2 -- The main button is readable in Night dark and High contrast dark

Task: T857 | State: ready for review (CLAIMED; browser preview only)

## What changed

- `src/looks/looks.ts`: `applyLook` sets the root's `data-look` to the painted look id and sets `data-look-night` only while it paints `look.darkTokens`. It deletes the night marker on light/default paints. This is transient DOM state; no saved look field or look-file format changed.
- `src/styles.css`: Plain `.primary` buttons use `var(--paper)` text for the built-in Night and High contrast night versions. The selector excludes the Color palette. The existing Default dark white-on-blue exception remains.
- `src/looks/looks.test.ts`: added coverage for Night dark, Night light and switching back to Default dark.
- `tests/lk-primary.spec.ts`: adds 10 scenarios for Default light/dark, Paper, Sepia, Night light/dark, High contrast light/dark, and Color light/dark. Each measures the actual Projects button colors, then captures rest, hover, keyboard focus and two selected project names at 2560 x 1415 and 1240 x 840. It measures the selected name against the first non-transparent background and logs the ratio. Night dark also captures the new-project dialog's Save button.

The pre-existing uncommitted `src/styles.css` changes from other wave work were preserved; this task added only the selector beside `.primary`.

## Fail-first

The first two preview attempts built but could not bind the local server (`EPERM` on ports 1421 and 1420) under the sandbox, so neither reached Playwright. The retry with the approved escalation path ran the test on slot 1:

```text
✘ primary and selected names: night dark plain
  Night dark text rgb(255, 255, 255) on rgb(134, 182, 255): 2.0692:1; expected >= 4.5:1
✘ primary and selected names: high-contrast dark plain
  High contrast dark text rgb(255, 255, 255) on rgb(108, 182, 255): 2.1488:1; expected >= 4.5:1
2 failed, 8 passed
```

The check failed for the intended low-contrast labels. All ten selected-name measurements were above 4.5:1 on this run. Log: `node_modules/.cache/personal-word-beta/v7/LK-2-logs/fail-first-escalated.log`.

## Checks

- `npx tsc -b` -- exit 0, no output.
- Test-file type check: `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/lk-primary.spec.ts` -- exit 0, no output.
- `npm test -- src/looks/looks.test.ts src/designTokens.test.ts` -- 2 files passed, 45 tests passed.
- `npm test -- src/layoutPrimitives.test.ts` -- 1 file passed, 3 tests passed; no layout budget changes.
- `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` -- 3 files passed, 33 tests passed.
- `scripts/test-slot.sh "LK-2 acceptance" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/lk-primary.spec.ts tests/my-looks.spec.ts tests/my-palette.spec.ts tests/my-defaults.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/LK-2'` -- built, then 39 passed and 6 skipped. The 6 skipped are the existing screenshot-only cases in `tests/my-looks.spec.ts`, matching `BASELINE.md` (17 executed, 6 skipped); `my-palette` and `my-defaults` each ran all 6 baseline cases; all 10 new LK-2 cases executed. Log: `node_modules/.cache/personal-word-beta/v7/LK-2-logs/acceptance.log`.
- After adding explicit color invariance assertions, `scripts/test-slot.sh "LK-2 focused recheck" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npx playwright test tests/lk-primary.spec.ts --workers 1 --trace off --output node_modules/.cache/personal-word-beta/v7/LK-2-verify'` -- 10 passed. The Default dark Plain button remained white on `rgb(100, 168, 255)`; Color buttons remained white on `rgb(0, 114, 239)` light and `rgb(0, 116, 232)` dark. Log: `node_modules/.cache/personal-word-beta/v7/LK-2-logs/verify.log`.
- `python3 docs/agent-work/2026-12-13-0.7.0/tools/plancheck.py --checks LK-2` -- exit 0, `problems: 0`.
- `git diff --stat -- src/looks/builtin.ts src/looks/lookFile.ts` -- empty.
- The stop check found no spec/unit test that reads all of `document.documentElement.dataset` or all root attributes. Existing tests read `dataset.theme` specifically or set `dataset.palette`.

### Painted-color measurements

Selected project-name contrast, measured at the 1240 x 840 screenshot state, against the first non-transparent background:

| Look and mode | Text | Background | Ratio |
|---|---|---|---:|
| Default light, Plain | `rgb(0, 105, 217)` | `rgb(255, 255, 255)` | 5.22:1 |
| Default dark, Plain | `rgb(100, 168, 255)` | `rgb(32, 32, 35)` | 6.64:1 |
| Paper, Plain | `rgb(31, 92, 153)` | `rgb(251, 250, 246)` | 6.59:1 |
| Sepia, Plain | `rgb(138, 74, 14)` | `rgb(244, 236, 216)` | 5.82:1 |
| Night light, Plain | `rgb(31, 95, 192)` | `rgb(244, 246, 251)` | 5.62:1 |
| Night dark, Plain | `rgb(134, 182, 255)` | `rgb(20, 22, 28)` | 8.74:1 |
| High contrast light, Plain | `rgb(0, 64, 160)` | `rgb(255, 255, 255)` | 9.37:1 |
| High contrast dark, Plain | `rgb(108, 182, 255)` | `rgb(0, 0, 0)` | 9.77:1 |
| Default light, Color | `rgb(0, 98, 205)` | `rgb(255, 255, 255)` | 5.79:1 |
| Default dark, Color | `rgb(65, 160, 255)` | `rgb(32, 32, 35)` | 5.96:1 |

At rest the two repaired button labels now use the page/paper text color and meet 4.5:1. Hover and keyboard-focus checks also passed. The Default dark Plain button remains white text as documented. The focused recheck confirmed the Color palette button's white text and light/dark blue backgrounds stayed unchanged.

## Pictures

81 Chromium screenshots are in the Playwright output directory `node_modules/.cache/personal-word-beta/v7/LK-2/`: 80 project-page pictures (10 look/palette scenes x 2 window sizes x rest/hover/focus/two-selected) and the Night dark Save-dialog picture at 1240 x 840. I visually inspected the Night dark and High contrast dark projects screens and the Night dark dialog: button text reads clearly, including the dialog's Save button. The screenshots are browser preview evidence, not Mac WebKit evidence.

## Mac-only check

In the built Mac app at 2560 x 1440, open Projects. In Night dark and High contrast dark, check Start new project at rest, hover and keyboard focus; its dark text should be readable on the blue button. Open the blank-project title dialog and check Save. In Default dark, confirm the Plain button stays white; in Color light and dark, confirm its existing colors stay the same. The owner has not run this check.

## Document lines

In the built-in Night and High contrast looks, dark version, Plain primary-button text uses the look's own paper colour. The Default dark Plain primary stays white on blue; the Color palette is unchanged.

## Differences and limits

- Custom looks copied from Night keep white primary text, by design: the selector only targets the built-in `night` and `high-contrast` ids.
- All automated visual evidence is Chromium browser preview. The Mac app, native WebKit and owner hand check remain outstanding; results are CLAIMED, not VERIFIED.
