# SB-1 — The citation card lights no heading; Fragments and Research stay lit with their panels

Status: **CLAIMED**

## What changed
- `src/components/ProjectSidebar.tsx`:
  - Added optional `cardOpen?: boolean` prop to `Props`.
  - Updated `titleSelected` in `group()` so `id === "research"` does not light from `activeDestination === "research"` while `props.cardOpen` is true:
    `const titleSelected = (props.activeDestination === id && !ms && !(id === "research" && props.cardOpen)) || (id === "read" && mode === "read");`
  - When `cardOpen` is false (either Floating mode is off, or a source is opened in the full Research panel), `Research` stays lit (`font-weight: 700` in `--text`, `data-open="true"`). `Fragments` continues to stay lit while the Fragment library panel is open.
- `src/App.tsx`:
  - Passed `cardOpen={showCard}` to `<ProjectSidebar>` on the existing `activeDestination={destination}` line (zero net line growth for RATCHET).
- `tests/sb-panel-heading.spec.ts`:
  - Added four behavioral tests (Cases A, B, C, D) verifying `font-weight`, computed `--text` color, and `data-open` on `Research` and `Fragments` headings across normal and floating modes.
  - Added 12 visual-check screenshots across `2560 x 1415` (floating citation card vs. full Research panel) and `1240 x 840` (normal Research panel), light and dark, Plain and Color palettes.

## Fail-first evidence
Ran `tests/sb-panel-heading.spec.ts` against the untouched tree (`SB-1-ff`):
- Case C (`floating on, citation card opens and lights no heading`) failed as expected:
  `Expected: < 600` / `Received: 700` on `.sidebar-group[data-group="research"] .group-title` while the floating `Add a citation` card was open.

## Checks run
- **TSC**: `npx tsc -b` -> exit 0 (0 errors).
- **Spec type-check**: `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/sb-panel-heading.spec.ts` -> exit 0 (0 errors).
- **BUDGET + GUARDS + RATCHET**: `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/fileSize.test.ts` -> 5 test files passed, 38 tests passed (0 failed, 0 skipped).
- **E2E (new spec, final build)**: `scripts/test-slot.sh "SB-1" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/sb-panel-heading.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/SB-1'` -> **5 passed (21.8s), 0 skipped**.
- **E2E (existing sidebar/appearance/citation-card suites)**: `tests/sidebar-selection.spec.ts` (29) + `tests/appearance.spec.ts` (21) + `tests/ap-citation-card.spec.ts` (4) -> **54 passed, 0 skipped**.

## Pictures inspected
All 12 shots live under `node_modules/.cache/personal-word-beta/v7/SB-1/sb-panel-heading-SB-1-shot-b547f--840-light-dark-Plain-Color/` and were inspected directly:
1. `sb1-2560-card-plain-light.png` (`2560 x 1415`, Floating on, Plain, light): Start on `Opening`; clicked `Research` heading to open the floating `Add a citation` card. Question: Is `Research` unbolded while the floating citation card is open and `Manuscript` still bold? **Yes** — `Manuscript` is bold, `Fragments` and `Research` are regular weight, card is crisp in the right margin.
2. `sb1-2560-card-plain-dark.png` (`2560 x 1415`, Floating on, Plain, dark): Same action in dark mode. **Yes** — `Research` unbolded, `Manuscript` bold, card readable in right margin.
3. `sb1-2560-card-color-light.png` (`2560 x 1415`, Floating on, Color, light): Same action in Color light. **Yes** — `Research` label is regular weight while keeping its amber section icon tint; `Manuscript` is bold.
4. `sb1-2560-card-color-dark.png` (`2560 x 1415`, Floating on, Color, dark): Same action in Color dark. **Yes** — `Research` label is regular weight with amber icon tint; `Manuscript` is bold.
5. `sb1-2560-panel-plain-light.png` (`2560 x 1415`, Floating on, Plain, light): Added manual source `Ada Lovelace`, closed card, clicked `Lovelace -- Untitled source` to open the full Research panel. Question: Does `Research` light up (bold) when the full Research panel is open? **Yes** — both `Manuscript` and `Research` are bold; `Fragments` is unbolded.
6. `sb1-2560-panel-plain-dark.png` (`2560 x 1415`, Floating on, Plain, dark): Same action in dark mode. **Yes** — `Manuscript` and `Research` are bold; `Fragments` is unbolded.
7. `sb1-2560-panel-color-light.png` (`2560 x 1415`, Floating on, Color, light): Same action in Color light. **Yes** — `Manuscript` and `Research` are bold with their section icon tints; `Fragments` is unbolded.
8. `sb1-2560-panel-color-dark.png` (`2560 x 1415`, Floating on, Color, dark): Same action in Color dark. **Yes** — `Manuscript` and `Research` are bold with their section icon tints; `Fragments` is unbolded.
9. `sb1-1240-panel-plain-light.png` (`1240 x 840`, Floating off, Plain, light): Clicked `Research` heading to open the full Research panel and revealed the sidebar via `Toggle sidebar`. Question: Is `Research` bold in `--text` while the full Research panel is open at 1240 x 840? **Yes** — `Manuscript` and `Research` are bold, `Fragments` is unbolded, full Research panel is open on the right.
10. `sb1-1240-panel-plain-dark.png` (`1240 x 840`, Floating off, Plain, dark): Same action in dark mode. **Yes** — `Manuscript` and `Research` are bold, `Fragments` is unbolded.
11. `sb1-1240-panel-color-light.png` (`1240 x 840`, Floating off, Color, light): Same action in Color light. **Yes** — `Manuscript` and `Research` are bold with their section icon tints; `Fragments` is unbolded.
12. `sb1-1240-panel-color-dark.png` (`1240 x 840`, Floating off, Color, dark): Same action in Color dark. **Yes** — `Manuscript` and `Research` are bold with their section icon tints; `Fragments` is unbolded.

## Mac-only check
WebKit / Tauri desktop rendering of the floating citation card and sidebar heading weight at 2560 x 1415 and 1240 x 840 was not run here (Playwright runs Chromium); verify in the built Mac app before release.

## Document lines
- **WR-f**: A heading is lit when it holds a row open in a pane or when its own panel is on screen: Research with the Research panel, Fragments with the Fragment library. The floating citation card lights no heading.
