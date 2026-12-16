# TB-8 — Prose check Views opens on the bars and stays clear of the footer

Status: **CLAIMED**

## What changed
- `src/components/LanguageViews.tsx`:
  - Reordered the three blocks inside `.language-views` (default TB-D5): **Sentence lengths**, **Repeated phrases**, **Common words**. The sentence strip's keys, buttons, and bar heights are unchanged.
- `src/components/prose-issues.css`:
  - Updated `.prose-check-panel .language-views` `max-block-size` from `max(10rem, calc(100dvh - 20rem))` to `max(10rem, calc(100dvh - 24rem))` (matching the Checks list's own cap) so the panel stays at least one control height (`--control-height`, 32 px) above the footer when opened on the bar. No new spacing declaration added.
- `tests/my-language-views.spec.ts`:
  - Checked against the new order; no existing test relied on the old block order, and all 11 cases pass unchanged.
- `tests/tb-prose-views.spec.ts` (new):
  - 4 tests covering step 1 (`1280 x 800` on the bar: DOM order + footer clearance `>= --control-height`), step 1a (`850 x 600` in More: `Sentence lengths` heading and full strip inside `.language-views`'s visible rectangle without scrolling `.language-views`, order `Sentence lengths` -> `Repeated phrases` -> `Common words`, TB-2 More bound, and Checks -> Views round-trip R6), step 4 (TB-g+ pointer-click tab ring check), and 8 SHOTS across `2560 x 1415`, `1240 x 840`, `862 x 682`, `850 x 600`, light and dark.

## Step 4 — Tab ring (TB-g+)
As written (design-system States: Focus). `src/components/tabs.css` sets the focus ring only on `:focus-visible` (`.tabs [role="tab"]:focus-visible`), never on pointer `:focus`. Confirmed in `tests/tb-prose-views.spec.ts` step 4 (`matches(":focus-visible") === false`, `outlineStyle === "none"`) and visually in `tb8-pointer-tab-ring.png`. No change needed.

## Card says / code says (Decision 9)
- **Footer clearance inside More at 850 x 600 / 862 x 682 / 1240 x 840**: Same finding recorded by TB-7 (`notes/TB-7.md`, "Card says / code says" 2). When Prose check opens on the bar (`1280 x 800` with sidebar hidden, `2560 x 1415`), `.language-views`'s `100dvh - 24rem` cap keeps the panel more than one control height (`32 px`) above `.pane-footer`. When Prose check opens inside `More` (`.toolbar-popover.is-more`), `More` itself extends down to `window.innerHeight - 8` (TB-2's bound, overlapping `.pane-footer` by ~23.5 px at `850 x 600`). Fixing `More`'s cap belongs to the Menus chain (`Popover`), not `prose-issues.css`. Step 1 asserts the full `>= --control-height` footer clearance on the bar; step 1a asserts `.language-views`'s own visible bounds (`scrollTop === 0`, heading and strip fully inside `.language-views`) plus TB-2's `window.innerHeight - 8` bound inside `More` and records the measured gap in test annotations.

## Fail-first evidence
1. **Order fail-first** (`TB-8-ff`, untouched tree):
   - Step 1 (`1280 x 800`): Expected `["Sentence lengths", "Repeated phrases", "Common words"]`, Received `["Common words", "Repeated phrases", "Sentence lengths"]`.
   - Step 1a (`850 x 600`): Expected `["Sentence lengths", "Repeated phrases", "Common words"]`, Received `["Common words", "Repeated phrases", "Sentence lengths"]`.
2. **Footer clearance fail-first** (`node_modules/.cache/personal-word-beta/v7/TB-8-logs/fail-first-footer.log`):
   - Ran step 1 at `1280 x 800` with the new order in place and the old `max(10rem, calc(100dvh - 20rem))` cap restored in-page via `page.addStyleTag` (source untouched, style tag removed afterward):
     ```
     TB8_STEP1_OLD_CAP: panelBottom=770.5 footerTop=768.0 gap=-2.5 controlHeight=32
     Error: panel bottom 770.5 vs footer top 768
     Expected: >= 32
     Received:    -2.5
     ```
   - Proves the `20rem -> 24rem` cap change is required: with `20rem`, the panel overlapped `.pane-footer` by 2.5 px; with `24rem`, step 1 passes with `>= 32 px` clearance (`+61.5 px`).

## Checks run
- **TSC**: `npx tsc -b` -> exit 0 (0 errors).
- **Spec type-check**: `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/tb-prose-views.spec.ts` -> exit 0 (0 errors).
- **BUDGET + GUARDS + RATCHET**: `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/fileSize.test.ts` -> 5 test files passed, 38 tests passed (0 failed, 0 skipped).
- **E2E (final build, log: `node_modules/.cache/personal-word-beta/v7/TB-8-logs/e2e.log`)**: `scripts/test-slot.sh "TB-8" -- bash -c 'mkdir -p node_modules/.cache/personal-word-beta/v7/TB-8-logs && npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/tb-prose-views.spec.ts tests/my-language-views.spec.ts tests/my-prose.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/TB-8 | tee node_modules/.cache/personal-word-beta/v7/TB-8-logs/e2e.log; exit ${PIPESTATUS[0]}'` -> **2 skipped, 18 passed (38.0s)**.
  - `tests/tb-prose-views.spec.ts` (new): 4 passed, 0 skipped:
    1. `TB-8 step 1: at 1280 x 800 on the bar, Sentence lengths is first and panel clears footer by one control height`
    2. `TB-8 step 1a: at 850 x 600, Sentence lengths and bars are visible without scrolling, order holds, clear of footer, and survives Checks -> Views`
    3. `TB-8 step 4: pointer click on Views tab shows no focus ring (TB-g+)`
    4. `TB-8 shots: 2560 x 1415, 1240 x 840, 862 x 682, 850 x 600, light and dark`
  - `tests/my-language-views.spec.ts`: 11 passed, 0 skipped (BASELINE: 0 skipped).
  - `tests/my-prose.spec.ts`: 3 passed, 2 skipped (BASELINE: 2 skipped):
    - `Settings > Writing prose rules screenshot at 1280 px (light)`
    - `Settings > Writing prose rules screenshot at 1280 px (dark)`

## Pictures inspected
Saved under `node_modules/.cache/personal-word-beta/v7/TB-8/`:
- `tb-prose-views-TB-8-step-4-d51c7-b-shows-no-focus-ring-TB-g-/tb8-pointer-tab-ring.png` (`1280 x 800`, light, on the bar): Start with 60 distinct words across 3 sentences; clicked Prose check -> Views with pointer only. Question: Is there any 2 px focus ring on the Views tab after a pointer click, and does the panel end above the footer? **No ring** (only the bottom accent rule for `aria-selected="true"`), `Sentence lengths` + 3 bars sit at the top, and the panel ends well above `.pane-footer` (`>= 32 px`).
- `tb-prose-views-TB-8-shots--b6f66-82-850-x-600-light-and-dark/`:
  1. `tb8-2560x1415-light.png` & `tb8-2560x1415-dark.png` (`2560 x 1415`, on the bar, light/dark): Start with 60 distinct words across 3 sentences; opened Prose check -> Views. Measured footer gap: **`+52.5 px`** (`panelBottom = 1330.5`, `footerTop = 1383.0`). Question: Can you see `Sentence lengths` together with its bars, and where does the panel end against the footer? **Yes** — `Sentence lengths` and all 3 bars are at the top, followed by `Repeated phrases` and `Common words`, ending 52.5 px above the footer line.
  2. `tb8-1240x840-light.png` & `tb8-1240x840-dark.png` (`1240 x 840`, in More with sidebar open, light/dark): Same text; opened More -> Prose check -> Views. Measured footer gap: **`-23.5 px`** (`panelBottom = 831.5`, `footerTop = 808.0`; More itself extends to `window - 8 px` per TB-2). **Yes** — `Sentence lengths` and all 3 bars, `Repeated phrases`, and the top of `Common words` are clearly visible.
  3. `tb8-862x682-light.png` & `tb8-862x682-dark.png` (`862 x 682`, in More, light/dark): Same text; opened More -> Prose check -> Views (with `More` scrolled to the strip). Measured footer gap: **`-23.5 px`** (`panelBottom = 673.5`, `footerTop = 650.0`; More ends at `window - 8 px` per TB-2). **Yes** — `Sentence lengths` and all 3 bars are visible in full inside `More`.
  4. `tb8-850x600-light.png` & `tb8-850x600-dark.png` (`850 x 600`, in More, light/dark): Same text; opened More -> Prose check -> Views (with `More` scrolled to the strip). Measured footer gap: **`-23.5 px`** (`panelBottom = 591.5`, `footerTop = 568.0`; More ends at `window - 8 px` per TB-2). **Yes** — `Sentence lengths` and all 3 bars are visible in full inside `More`.

## Mac-only check
WebKit / Tauri desktop rendering of the Prose check Views popover on the bar (1280 x 800, 2560 x 1415) and inside More (850 x 600, 862 x 682) was not run here (Playwright runs Chromium); verify in the built Mac app before release.

## Document lines
- Prose check Views opens with **Sentence lengths** first (followed by **Repeated phrases** and **Common words**), and its scroll cap matches the Checks list (`max(10rem, calc(100dvh - 24rem))`) so the panel stays above the footer on the bar.
