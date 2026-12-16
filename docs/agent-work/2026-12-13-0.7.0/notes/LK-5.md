# LK-5 -- Color palette: which sidebar icons take the section tint (reproduce only)

## What changed
- Created `tests/lk-section-colours.spec.ts` as a guard of the current Color palette behaviour.
- No product file changes (`src/` untouched; default is "leave as it is").

## Fail-first
- n/a: reproduce-only guard of today's look (`PLAN-LK.md` LK-5). Passes on the untouched tree.

## Measured values (Color palette)
- Light:
  - `manuscript`: `--tint = rgb(0, 98, 205)`, heading `.group-title svg = rgb(0, 98, 205)`, row `.entry-main svg = rgb(0, 98, 205)`
  - `fragments`: `--tint = rgb(30, 116, 52)`, heading `.group-title svg = rgb(30, 116, 52)`, row `.entry-main svg = rgb(30, 116, 52)`
  - `research`: `--tint = rgb(149, 86, 0)`, heading `.group-title svg = rgb(149, 86, 0)`, row `.entry-main svg = rgb(149, 86, 0)`
  - Research panel (`.research-panel` with a source open): `--tint-research = rgb(149, 86, 0)`, matching elements = `[]` (none)
- Dark:
  - `manuscript`: `--tint = rgb(65, 160, 255)`, heading `.group-title svg = rgb(65, 160, 255)`, row `.entry-main svg = rgb(65, 160, 255)`
  - `fragments`: `--tint = rgb(48, 209, 88)`, heading `.group-title svg = rgb(48, 209, 88)`, row `.entry-main svg = rgb(48, 209, 88)`
  - `research`: `--tint = rgb(255, 159, 10)`, heading `.group-title svg = rgb(255, 159, 10)`, row `.entry-main svg = rgb(255, 159, 10)`
  - Research panel (`.research-panel` with a source open): `--tint-research = rgb(255, 159, 10)`, matching elements = `[]` (none)

## Written rules
- `docs/design-system.md`, "Sidebar selection (wave 7 hierarchy; replaces the wave-4 and wave-3 rules)": "A lit **section heading** (`.sidebar-group[data-open] > .group-heading .group-title`, and `.group-title.selected`) is real bold (700) in `--text`, never tinted. In Color its icon keeps the section tint."
- `AGENTS.md`, "Product and UI": "The heading for any section holding what is on screen (main pane or either split pane) is bold in the normal text colour; its icons keep their section tint in Color mode."
- `src/styles.css` currently applies `color: var(--tint)` to `:is(.group-title svg, .entry-main svg)` inside `:root[data-palette="color"] .sidebar-group:is([data-group="manuscript"], [data-group-kind="manuscript"], [data-group="fragments"], [data-group="research"])`.
- Nothing written in `docs/design-system.md` ("Section colours and templates" or "Sidebar selection") or `AGENTS.md` ("Product and UI") decides whether row icons take the tint or gives the Research panel a section colour.

## New test cases (`tests/lk-section-colours.spec.ts`, 10 cases)
1. `Color palette: heading and row icons take --tint; Research panel does not (light)`
2. `Color palette: heading and row icons take --tint; Research panel does not (dark)`
3. `shots: sidebar in color light at 2560x1415`
4. `shots: sidebar in color dark at 2560x1415`
5. `shots: sidebar in plain light at 2560x1415`
6. `shots: sidebar in plain dark at 2560x1415`
7. `shots: sidebar in color light at 1240x840`
8. `shots: sidebar in color dark at 1240x840`
9. `shots: sidebar in plain light at 1240x840`
10. `shots: sidebar in plain dark at 1240x840`

## Check output
- TSC (test file):
  `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/lk-section-colours.spec.ts`
  exited 0, no errors.
- GUARDS:
  `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`
  ```
  Test Files  3 passed (3)
       Tests  33 passed (33)
  ```
- E2E (`scripts/test-slot.sh "LK-5" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/lk-section-colours.spec.ts tests/my-palette.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/LK-5'`):
  - `tests/my-palette.spec.ts`: 6 passed, 0 skipped (matches `BASELINE.md`: 6 passed, 0 skipped).
  - `tests/lk-section-colours.spec.ts`: 10 passed, 0 skipped (10 new cases).
  ```
  16 passed (54.1s)
  test-slot: 18:07:35 slot 2 released (LK-5) status=0
  ```

## Pictures (SHOTS)
All saved under `node_modules/.cache/personal-word-beta/v7/LK-5/`:
- Starting state: project with Manuscript section, Fragment ("Loose idea"), Research source ("RIS study") imported and opened in Research panel. Action: none (at rest). Question: "Which sidebar icons take the section tint in Color (light and dark) compared to Plain, and does the Research panel show any section tint?"
  - 2560 x 1415:
    - `lk-section-colours-shots-sidebar-in-color-light-at-2560x1415/lk5-sidebar-color-light-2560x1415.png`
    - `lk-section-colours-shots-sidebar-in-color-dark-at-2560x1415/lk5-sidebar-color-dark-2560x1415.png`
    - `lk-section-colours-shots-sidebar-in-plain-light-at-2560x1415/lk5-sidebar-plain-light-2560x1415.png`
    - `lk-section-colours-shots-sidebar-in-plain-dark-at-2560x1415/lk5-sidebar-plain-dark-2560x1415.png`
  - 1240 x 840:
    - `lk-section-colours-shots-sidebar-in-color-light-at-1240x840/lk5-sidebar-color-light-1240x840.png`
    - `lk-section-colours-shots-sidebar-in-color-dark-at-1240x840/lk5-sidebar-color-dark-1240x840.png`
    - `lk-section-colours-shots-sidebar-in-plain-light-at-1240x840/lk5-sidebar-plain-light-1240x840.png`
    - `lk-section-colours-shots-sidebar-in-plain-dark-at-1240x840/lk5-sidebar-plain-dark-1240x840.png`

## Mac-only check
- CLAIMED (Chromium only; native WebKit / built Mac app not checked here):
  - Hand-test line 7 (`PLAN-LK.md`): Palette: Color. Look at the sidebar: heading and row icons keep their section colours, as before, and the Research panel shows no section colour (LK-5, unchanged unless owner answered otherwise).

## Document lines
- None (no product change; default "leave as it is").
