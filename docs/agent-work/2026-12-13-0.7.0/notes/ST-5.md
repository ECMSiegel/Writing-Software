# ST-5 notes (w1d-sonnet-k) -- CLAIMED, not VERIFIED

## What changed
- `src/settings/ShortcutsSettings.tsx`: `li` gets `data-recording`; Change/Cancel gets `aria-pressed`; an effect focuses the row's first button and `scrollIntoView({block:"nearest"})` on the whole `li` when recording starts and after a refusal; the status `p` is `visually-hidden` when a row holds the message (`messageAction` set), still holds the text.
- `src/settings/shortcuts-settings.css`: listening key cell weight 600 + `--accent`; the status rule's min-height/margin now `:not(.visually-hidden)` (it otherwise kept the hidden line 1.4em tall). No new spacing declaration (count unchanged).
- `src/settings/settings-dialog.css`: `.modal-backdrop .dialog:has(.settings-dialog-body):focus-visible { outline: none; }`.
- `tests/st-shortcuts-recording.spec.ts` (new, 4 cases): "the listening row is marked and its refusal shows in the row, in view"; "a refusal on the bottom visible row stays whole and in view; one message only, in the row (862 x 682)" and "(850 x 600)" (covers steps 8 and 9); "the Settings frame draws no focus outline of its own".
- `cb-shortcuts-status.spec.ts` and `shortcuts.spec.ts` needed no edit (hidden status still holds the text; they pass).

## Fail-first (untouched tree)
2 failed, 1 passed: `toHaveAttribute data-recording` got "null" (case 1); bottom-row case: `inside(row, panel)` false (row cut by the panel). The frame-outline case passed on the untouched tree (Chromium draws no outline on programmatic focus); it is a guard, the real check is the Mac-only line.

## Checks
- TSC: `npx tsc -b` no output. Test file tsc (brief's command): no errors.
- BUDGET+GUARDS: 4 files, 36 tests passed.
- E2E (3 specs): `21 passed (45.3s)`, slot released status=0. Log: node_modules/.cache/personal-word-beta/v7/ST-5-logs/run4.log
- Pictures looked at (1240 x 840 refused-light: Zoom in row shows accent bold "Press keys...", Cancel focused, red refusal under the row inside the panel, no status line gap; 850 x 600 bottom row: "Open note at caret" row and its message whole at panel bottom). recording/refused dark and 862 x 682 saved, not individually viewed. NOT taken: 2560 x 1415 (specs use 1240 x 840, 862 x 682, 850 x 600).

## Mac-only check
Click Change on Zoom in, press a key: no ring round the popover; the listening row reads in accent; press Cmd+C: refusal shows on that row, in view.

## Document lines
Shortcuts: the row that is listening shows its key in accent bold and its button reads Cancel; a refused key shows under that row.


## Repair (`w1d-gemini-a`, 2026-12-15) -- CLAIMED, not VERIFIED
Addressed all four items from `w1d-rev-i`'s rejection (no product code changed; item 2 passed without changing product code):

1. **2560 x 1415 SHOTS added first**: updated `tests/st-shortcuts-recording.spec.ts` to run the recording/refusal case at `2560 x 1415` first, then `1240 x 840`, saving `recording-{2560,1240}-{light,dark}.png` and `refused-{2560,1240}-{light,dark}.png`, and also saving both light and dark for `862 x 682` and `850 x 600` (`bottom-row-{862,850}-{light,dark}.png`).
2. **Stop-and-ask check (Enter/Space while recording)**: added `"Enter and Space while recording do not activate the focused Cancel button"` to `tests/st-shortcuts-recording.spec.ts`. Recording on `Zoom in` focuses `Cancel` (`aria-pressed="true"`), then pressing `Enter` and `Space` each keeps `data-recording`, keeps `Cancel` visible with `aria-pressed="true"`, shows the in-row no-modifier refusal (`Add Command, Control or Option`), and leaves `Zoom in`'s chord unchanged after Escape. Passed.
3. **Visible side effect noted**: because `Cancel` now carries `aria-pressed="true"`, global `button[aria-pressed="true"]` (`src/styles.css:547` and `:1375`) renders `Cancel` at font-weight 600 in the normal text colour (not accent, as `.settings-button` colour wins). Visible in all recording/refused shots.
4. **Checks after repair**:
   - Test-file TSC (`npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/st-shortcuts-recording.spec.ts`): exit 0 (no errors).
   - E2E (`scripts/test-slot.sh "ST-5" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/st-shortcuts-recording.spec.ts tests/cb-shortcuts-status.spec.ts tests/shortcuts.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/ST-5'`):
     ```text
     Running 23 tests using 3 workers
     23 passed (48.1s)
     test-slot: 16:18:02 slot 1 released (ST-5) status=0
     ```
     Breakdown: 17 baseline (`tests/cb-shortcuts-status.spec.ts` 1 + `tests/shortcuts.spec.ts` 16, 0 skipped) + 6 cases in `tests/st-shortcuts-recording.spec.ts` (0 skipped):
     1. `the listening row is marked and its refusal shows in the row, in view (2560 x 1415)`
     2. `the listening row is marked and its refusal shows in the row, in view (1240 x 840)`
     3. `Enter and Space while recording do not activate the focused Cancel button`
     4. `a refusal on the bottom visible row stays whole and in view; one message only, in the row (862 x 682)`
     5. `a refusal on the bottom visible row stays whole and in view; one message only, in the row (850 x 600)`
     6. `the Settings frame draws no focus outline of its own`

### Picture list (Decision 8; all 12 pictures individually inspected)
Saved under `node_modules/.cache/personal-word-beta/v7/ST-5/`.
Question for every picture: Is the listening row clearly marked in bold `--accent` with its button reading `Cancel`, is there no focus ring round the Settings popover frame, and (in refusal shots) is the refusal message whole and readable directly under that row inside the panel's viewport?

- **2560 x 1415** (`st-shortcuts-recording-the-d9eab-he-row-in-view-2560-x-1415-/`; starting state: new project "Shortcut recording 2560", Settings > Shortcuts with all groups expanded, scrolled to `Zoom in`):
  - `recording-2560-light.png` (action: click Change on Zoom in; light): Yes — `Zoom in` shows `Press keys...` in bold accent, `Cancel` is weight 600 in text colour, no ring round the popover frame.
  - `recording-2560-dark.png` (action: same; dark): Yes — `Press keys...` in bold accent on dark surface, `Cancel` weight 600 in text colour, no frame ring.
  - `refused-2560-light.png` (action: press Cmd+C while recording; light): Yes — `Zoom in: That shortcut is reserved by macOS.` appears directly under `Zoom in` in red, whole and inside the panel; no status gap above the groups.
  - `refused-2560-dark.png` (action: same; dark): Yes — refusal line readable in dark-mode red directly under `Zoom in`, whole and inside the panel.
- **1240 x 840** (`st-shortcuts-recording-the-75537-the-row-in-view-1240-x-840-/`; starting state: new project "Shortcut recording 1240", Settings > Shortcuts with all groups expanded, scrolled to `Zoom in`):
  - `recording-1240-light.png` (action: click Change on Zoom in; light): Yes — `Press keys...` in bold accent, `Cancel` weight 600 in text colour, no frame ring.
  - `recording-1240-dark.png` (action: same; dark): Yes — `Press keys...` in bold accent, `Cancel` weight 600 in text colour, no frame ring.
  - `refused-1240-light.png` (action: press Cmd+C while recording; light): Yes — refusal message whole directly under `Zoom in` inside the panel, no top status gap.
  - `refused-1240-dark.png` (action: same; dark): Yes — refusal message whole directly under `Zoom in` inside the panel, readable in dark mode.
- **862 x 682** (`st-shortcuts-recording-a-r-c0310--only-in-the-row-862-x-682-/`; starting state: new project "Shortcut refusal 862", all groups open, `Open note at caret` scrolled to the bottom of the panel):
  - `bottom-row-862-light.png` (action: click Change, press Cmd+C; light): Yes — `Open note at caret`, `Press keys...`, `Cancel`, and the refusal line are all whole inside the panel's bottom edge (refusal line sits inside the panel's bottom scroll fade so reads slightly paler; ST-14's `scroll-fade.css` scope).
  - `bottom-row-862-dark.png` (action: same; dark): Yes — whole row, `Cancel`, and refusal line inside the panel on dark surface (same bottom scroll-fade observation).
- **850 x 600** (`st-shortcuts-recording-a-r-98ac2--only-in-the-row-850-x-600-/`; starting state: new project "Shortcut refusal 850", all groups open, `Open note at caret` scrolled to the bottom of the panel):
  - `bottom-row-850-light.png` (action: click Change, press Cmd+C; light): Yes — whole row, `Cancel`, and refusal line inside the panel at the minimum supported window size (same bottom scroll-fade observation).
  - `bottom-row-850-dark.png` (action: same; dark): Yes — whole row, `Cancel`, and refusal line inside the panel on dark surface.
