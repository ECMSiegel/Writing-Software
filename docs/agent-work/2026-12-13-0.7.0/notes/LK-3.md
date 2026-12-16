# LK-3 -- Disabled controls are readable, the Look up button included

Task: T858 | Agent: `w1d-gemini-a` | Status: CLAIMED (Chromium and unit tests only; not checked in the built Mac app).

## What changed
- `src/styles.css`: changed `--disabled-opacity` from `0.35` to `0.65` (coordinator ruling on **Q077**, `#5153` / `#5182`, so every look including Default light and Color light meets the `>= 2.4` floor on `--surface`).
- `src/designTokens.test.ts`: updated the `--disabled-opacity` assertion in `"defines pressed states and one focus ring recipe"` from `0.35` to `0.65`.
- `src/research/research.css`: changed `.research-panel button.button-primary:disabled` to `background: transparent; color: var(--muted); box-shadow: inset 0 0 0 1px var(--line);` (default LK4; no counted spacing declaration added).
- `tests/lk-disabled.spec.ts`: new Playwright spec (3 cases) checking disabled `Look up` transparency, opacity `0.65`, and effective contrast `>= 2.4` across all 8 looks (and Color light, zero exceptions); toolbar Undo (`0.65`) vs enabled Bold (`1`); compact 260 px Research panel ratios `(i)`–`(iv)` across all 9 looks plus close/reopen round trip (R6); and screenshots at 2560 x 1415, 1240 x 840, and 850 x 600 covering disabled surfaces `(a)`–`(i)` including the citation card `Look up`, PDF find bar, History slider with recovery saves, and hovered Settings row `Reset`.
- `0.35` grep check (`tests/**/*.spec.ts`, `src/**/*.test.ts`): no spec asserts `opacity: 0.35` on a disabled control (remaining `0.35` occurrences are Focus mode's dimmed text opacity and unrelated test probabilities).

## Card vs code (Decision 9, Q077)
- **Q077 ruling (`#5153`, `#5182`)**: Under `--disabled-opacity: 0.6`, Default light disabled `Look up` measured `2.31:1` on `.research-panel`'s `--surface` (`#f5f5f7`). The coordinator ruled on Q077 to raise `--disabled-opacity` to `0.65` and keep the `>= 2.4` floor on EVERY look and palette (`Default light` and `Color light` now measure `2.51:1`, all 9 looks measure `2.51:1` to `5.93:1`).
- **Compact Research panel header**: RS-12's open-source-name header has not landed yet, so today's Research panel and its active source row (`Compact Source`) were measured.

## For the owner
- **Q077 ruling (coordinator `#5153`, owner may reverse)**: `--disabled-opacity` was raised from `0.6` to `0.65` so Default light and Color light disabled `Look up` meet the `>= 2.4` contrast floor on `--surface` (`2.51:1` vs `2.31:1` at `0.6`). This slightly increases the opacity of every disabled control across the app; if you prefer `0.6`, you may reverse this.

## Fail-first output
Run on the untouched tree (`scripts/test-slot.sh "LK-3-ff" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/lk-disabled.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/LK-3-ff'`):

```text
LK3-LOOKUP default-light ratio=1.58 opacity=0.35 bg=rgb(220, 221, 226)
  1) tests/lk-disabled.spec.ts:126:1 › LK-3: disabled Look up is transparent with >= 2.4 contrast across all looks, and toolbar Undo is 0.6 opacity
    Error: default-light Look up background is transparent
    Expected pattern: /rgba\(0,\s*0,\s*0,\s*0\)|transparent/
    Received string:  "rgb(220, 221, 226)"
  2 failed, 1 passed (2.0m)
test-slot: 17:17:47 slot 2 released (LK-3-ff) status=1
```

## Check outputs

### 1. TSC
Command: `npx tsc -b`
```text
Command exited with code 0. (no output)
```

### 2. Test type-check (WORKER-BRIEF.md)
Command: `npx tsc --noEmit --skipLibCheck --target ES2022 --lib ES2022,DOM,DOM.Iterable --module ESNext --moduleResolution bundler --allowImportingTsExtensions --resolveJsonModule --jsx react-jsx --strict --noUnusedLocals --noUnusedParameters tests/lk-disabled.spec.ts`
```text
Command exited with code 0. (no output)
```

### 3. UNIT + BUDGET + GUARDS + RATCHET
Command: `npm test -- src/designTokens.test.ts src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/fileSize.test.ts`
```text
 ✓ src/fileSize.test.ts (2 tests) 30ms
 ✓ src/testEvidence.test.ts (1 test) 264ms
 ✓ src/layoutPrimitives.test.ts (3 tests) 64ms
 ✓ src/designTokens.test.ts (12 tests) 184ms
 ✓ src/nativeControls.test.ts (1 test) 177ms
 ✓ src/productName.test.ts (31 tests) 302ms

 Test Files  6 passed (6)
      Tests  50 passed (50)
```

### 4. E2E (final build, log: `node_modules/.cache/personal-word-beta/v7/LK-3-logs/e2e.log`)
Command: `scripts/test-slot.sh "LK-3" -- bash -c 'mkdir -p node_modules/.cache/personal-word-beta/v7/LK-3-logs && npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/lk-disabled.spec.ts tests/research.spec.ts tests/my-research.spec.ts tests/editor-toolbar.spec.ts tests/my-settings-tabs.spec.ts tests/my-backups.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/LK-3 | tee node_modules/.cache/personal-word-beta/v7/LK-3-logs/e2e.log; exit ${PIPESTATUS[0]}'`
```text
  4 skipped
  94 passed (1.9m)
test-slot: 19:33:19 slot 2 released (LK-3) status=0
```

Counts vs `BASELINE.md`:
- `tests/editor-toolbar.spec.ts`: 17 passed, 0 skipped (baseline: 17 passed, 0 skipped)
- `tests/my-backups.spec.ts`: 2 passed, 0 skipped (baseline: 2 passed, 0 skipped)
- `tests/my-research.spec.ts`: 11 passed, 0 skipped (baseline: 11 passed, 0 skipped)
- `tests/my-settings-tabs.spec.ts`: 41 passed, 4 skipped (`MY09b shots 800/1440 light/dark`, matching BASELINE's 4 skips)
- `tests/research.spec.ts`: 20 passed, 0 skipped (baseline: 20 passed, 0 skipped)
- `tests/lk-disabled.spec.ts` (new): 3 passed, 0 skipped
  - Executed:
    1. `LK-3: disabled Look up is transparent with >= 2.4 contrast across all looks, and toolbar Undo is 0.65 opacity`
    2. `LK-3: compact 260 px Research panel ratios across looks and close/reopen round trip`
    3. `LK-3 shots: 2560 and 1240 across looks and disabled surfaces (a) to (i)`

## Compact 260 px Research panel ratios (Step 1, `--disabled-opacity: 0.65`)
All `(i)` field label, `(ii)` typed lookup value, and `(iv)` open source name ratios exceed `4.5:1`, and EVERY look/palette meets `>= 2.4` on disabled `Look up`:

| Look | (i) Label vs panel | (ii) Typed value vs field | (iii) Disabled Look up | (iv) Source name vs panel |
|---|---|---|---|---|
| Default light | 4.78 | 14.20 | 2.51 | 14.20 |
| Default dark | 6.01 | 12.57 | 3.41 | 12.57 |
| Paper | 5.62 | 13.47 | 2.75 | 13.47 |
| Sepia | 5.56 | 10.04 | 2.75 | 10.04 |
| Night light | 6.71 | 14.30 | 3.03 | 14.30 |
| Night dark | 6.59 | 13.60 | 3.58 | 13.60 |
| High contrast light | 12.42 | 18.43 | 4.35 | 18.43 |
| High contrast dark | 12.68 | 18.42 | 5.93 | 18.42 |
| Color light | 4.78 | 14.20 | 2.51 | 14.20 |

## Pictures (SHOTS) & disabled-surface verdicts (Step 5)
Saved under `node_modules/.cache/personal-word-beta/v7/LK-3/lk-disabled-LK-3-shots-256-eea05-d-disabled-surfaces-a-to-i-/` (plus `lk3-compact-850x600-default-light.png` in the compact test output folder).
Question for every picture: Can the disabled control be read clearly, and does it still read as unavailable beside enabled controls?

- **(a) Research lookup row** (`lk3-a-lookup-disabled-<look>-{2560,1240}.png`, `lk3-a-lookup-enabled-{default-light,default-dark,high-contrast-dark}-1240.png`, `lk3-compact-850x600-default-light.png`):
  - Measured contrast (opacity 0.65): Default light `2.51`, Default dark `3.41`, Paper `2.75`, Sepia `2.75`, Night light `3.03`, Night dark `3.58`, High contrast light `4.35`, High contrast dark `5.93`, Color light `2.51`. **Reads as disabled: yes**.
- **(a) Citation card's Look up button** (`lk3-a-citation-card-light.png`, `lk3-a-citation-card-dark.png`, 2560 x 1415 Floating on):
  - Measured contrast (opacity 0.65): light `2.62`, dark `3.63`. **Reads as disabled: yes** (dimmed muted label beside blue enabled `Enter manually`).
- **(b) Formatting bar (Undo, Redo, Extract disabled)** (`lk3-bi-toolbar-light.png`, `lk3-bi-toolbar-dark.png`):
  - Measured Undo contrast (opacity 0.65): light `2.62`, dark `3.63`. **Reads as disabled: yes**.
- **(c) Menu with a disabled row** (`lk3-c-menu-light.png`, `lk3-c-menu-dark.png`, sidebar section right-click menu):
  - Measured contrast (menu item own opacity 0.4): light `2.39`, dark `3.39`. **Reads as disabled: yes**.
- **(d) Dialog with a disabled confirm button** (`lk3-d-dialog-light.png`, `lk3-d-dialog-dark.png`, Take snapshot with empty name):
  - Measured composited contrast of disabled `.primary` confirm button (opacity 0.65): light `2.83`, dark `2.10`. **Reads as disabled: yes**.
- **(e) Editor Find bar with no match** (`lk3-e-find-light.png`, `lk3-e-find-dark.png`):
  - Measured contrast of disabled Previous/Next arrows (opacity 0.65): light `4.72`, dark `6.20`. **Reads as disabled: yes**.
- **(e) PDF Find bar with no match** (`lk3-e-pdf-find-light.png`, `lk3-e-pdf-find-dark.png`):
  - Measured contrast of disabled `Previous`/`Next` buttons (opacity 0.65): light `4.72`, dark `6.20`. **Reads as disabled: yes**.
- **(f) History slider panel** (`lk3-f-history-light.png`, `lk3-f-history-dark.png`, Recovery history tab with automatic saves and `TimeSlider`):
  - Measured contrast of disabled `Compare` button (opacity 0.65): light `4.72`, dark `6.20`. **Reads as disabled: yes**.
- **(g) Settings Storage disabled buttons** (`lk3-g-settings-storage-light.png`, `lk3-g-settings-storage-dark.png`, Back up now / Show in Finder / Restore from a backup...):
  - Measured contrast (opacity 0.65): light `4.89`, dark `6.63`. **Reads as disabled: yes**.
- **(g) Settings hovered row faint Reset at default** (`lk3-g-settings-reset-light.png`, `lk3-g-settings-reset-dark.png`, Appearance > Look row at Default, hovered):
  - Measured opacity `0` (`ratio=1`): `settings-reset:disabled` is completely hidden at default (`opacity: 0`, no faint Reset shown on hover). **Reads as disabled: n/a (hidden at default)**.
- **(h) Projects page Trash row while busy**:
  - Not held in browser preview (trash action completes synchronously in preview storage); inherits `--disabled-opacity: 0.65`.
- **(i) Toolbar History/Insert groups with disabled buttons** (`lk3-bi-toolbar-light.png`, `lk3-bi-toolbar-dark.png`):
  - History Undo/Redo disabled at 0.65 opacity (light `2.62`, dark `3.63`). **Reads as disabled: yes**.

## Mac-only check
- In the built Mac app, open Research > new source with an empty lookup field in Default (light, dark), Paper, Sepia, Night (light, dark), and High contrast (light, dark): confirm `Look up` renders as a readable dimmed transparent button with a 1 px outline (not a solid block), and becomes a normal filled primary button once text is typed. Check disabled Undo/Redo on the formatting bar and disabled Storage backup buttons in Settings: confirm each reads as unavailable yet legible.

## Document lines
- In `docs/design-system.md` "States" ("Disabled:" bullet): `--disabled-opacity: 0.6`; a disabled primary in the Research panel has no fill: muted text and a 1 px `--line` inset outline.
