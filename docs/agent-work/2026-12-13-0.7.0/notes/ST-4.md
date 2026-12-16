# ST-4 -- Shortcuts tab looks like the other tabs (T925, w1-sonnet-d)
State: CLAIMED (Chromium only).

## What changed
- `src/settings/ShortcutsSettings.tsx`: removed the tab's own `<h2>Shortcuts</h2>` (region keeps `aria-label`); filter is a `label.settings-field.row.gap-3` with a `.settings-label` "Filter shortcuts" and the search input; Save key set..., Load key set... and Reset all are `.settings-button` in a `.settings-field` row with an empty `.settings-label` (so they start in the controls column); Change is `.settings-button`; per-row Reset is `.settings-text-action`; an action with no key shows "None".
- `src/settings/shortcuts-settings.css`: the `ul` is the one grid (four tracks, `column-gap` moved from the `li`'s `gap`); each `li` is `grid-template-columns: subgrid; grid-column: 1 / -1`; "Not editable" spans tracks 3 to the end; the `.shortcut-filter input` rule removed (no longer used). Layout budget count stays 4 (gap -> column-gap, nothing added).
- `tests/my-keys.spec.ts`: the old-key case expected an empty key cell (`toHaveText("")`); now "None".
- `tests/shortcuts.spec.ts`: no assertion read the old buttons' look, no edit needed.
- Created `tests/st-shortcuts-layout.spec.ts` (3 cases, one per size: 2560 x 1415, 1240 x 840, 862 x 682).

## Specs found (repair, w1-opus-repair-a, registered on T925 before editing)
- `tests/my-settings-rows.spec.ts`: test "the Shortcuts header is spaced by the layout primitives" reads `.shortcut-filter`, `:scope > .cluster` and `h2`, all removed by this card (rejection item 1).
- `tests/my-settings-tabs.spec.ts`: test "every tab has 24 px between the strip and its first heading, on the page and in the dialog" reads `[role=tabpanel] h2`; Shortcuts has none now (rejection item 2). This file is also on ST-1 (T924), which nobody holds yet; this repair goes first (launch message).

## Fail-first (untouched tree, log `v7/ST-4-logs/failfirst.log`, run with only the first two sizes)
```
Error: expect(locator).toHaveCount(expected) failed
Locator:  getByRole('region', { name: 'Shortcuts' }).getByRole('heading', { name: 'Shortcuts', exact: true })
Expected: 0   Received: 1
  2 failed  (1240 x 840, 862 x 682)
```
The first assertion in the spec stops the case, so the later assertions (key edge, borders, controls column, None) were not shown failing separately on the old tree.

## Checks
- TSC `npx tsc -b`: no output, exit 0.
- BUDGET: `Test Files 1 passed (1) / Tests 3 passed (3)`; shortcuts-settings.css still 4.
- GUARDS: `Test Files 3 passed (3) / Tests 33 passed (33)`.
- Test files tsc (strict, per brief): no output, exit 0 (tests/st-shortcuts-layout.spec.ts, tests/my-keys.spec.ts).
- E2E (`v7/ST-4-logs/e2e2.log`): `Running 24 tests using 3 workers` ... `24 passed (28.8s)`, 0 skipped. BASELINE: cb-shortcuts-status 1, my-keys 4, shortcuts 16 = 21; plus 3 new = 24. New titles: "ST-4: the Shortcuts tab lines up with the other tabs at 2560 x 1415" / "... at 1240 x 840" / "... at 862 x 682".

## Pictures (Playwright output folder `node_modules/.cache/personal-word-beta/v7/ST-4/st-shortcuts-layout-ST-4-t-*/`)
At each of 2560 x 1415 (first), 1240 x 840, 862 x 682: `shortcuts-closed-<w>-<light|dark>.png` (start: Settings > Shortcuts, all groups closed; question: do the filter label and field sit in the label and controls columns, and are Save/Load boxed?) and `shortcuts-edit-<w>-<light|dark>.png` (Edit group open; question: do the key cells end at one x including Undo and Redo, and is Change boxed with a quiet Reset?). 850 x 600 not taken (card names 862 x 682 only; the brief's 850 rule adds it where a card names 862 -- not taken: not run).

## Card / code differences
- None found. Subgrid works in the test Chromium.

## Mac-only check
- Open Settings > Shortcuts in the built app: the key column ends at one edge in every group; Save/Load/Reset all are boxed and start under the dropdown column; a row with no key reads "None".

## Document lines
- docs/design-system.md (Settings, Shortcuts): "The Shortcuts tab has no heading of its own. Its filter, Save, Load and Reset all follow the label and controls columns; the list is one grid, so every key ends at one edge; Change is a boxed button, a row's Reset is a plain text action; an action with no key reads None."

## Repair (w1-opus-repair-a, after rejection by w1-rev-b 2026-12-14T19:49; reviewer now w1-rev-c)
Both specs were registered on T925 and listed under "Specs found" above before any edit. The boxed Change buttons standing edge to edge (owner question Q060) were left as the card says (option A): nothing changed for it.

1. `tests/my-settings-rows.spec.ts`, "the Shortcuts header is spaced by the layout primitives": rewritten for the new structure (titleToFilter dropped). It now measures the three `:scope > .settings-field` rows: filter row to Save/Load row 16 (gap-4), Save to Load 12 (gap-3), Save/Load row to the first group 16, group heading to list 8 (gap-2), last group to the Reset all row 16, and the filter field, Save and Reset all share one left edge (0). Every expected number is a layout-primitive step; the run gave exactly these.
   - Also in this spec (Decision 7, the same card's break, found on the first re-run, log `v7/ST-4-logs/repair-e2e-run1-3-failed.log`): "at 800 px every row with a single-line control is one line ..." and "at 1440/800 px the label text of every single-line row is centred on its control ..." failed with `Shortcuts / : label text centre -372.0, control centre 16.0` (and -624.0). Cause: the Save/Load and Reset all rows carry an empty `aria-hidden` `.settings-label` so their buttons start in the controls column, and the centring test measured the text box of an empty label. Repair (test only): `measureRows` marks `labelEmpty`; the 800 px one-line test leaves an empty label out of the centres (height, overflow and spill still checked), and the centring test skips rows that have no label text. No product change.
2. `tests/my-settings-tabs.spec.ts`, "every tab has 24 px between the strip and its first heading ...": its helper `gapUnderStrip` (used only by this test) now takes the tab panel's `h2`, or for Shortcuts (no heading of its own) the first child of `.shortcuts-settings` (the filter row). Measured: `PAGE-GAP {"General":24,"Appearance":24,"Writing":24,"Shortcuts":24,"Goals":24,"Storage":24}`, `DIALOG-GAP {"General":24,"Appearance":24,"Writing":24,"Shortcuts":24,"Storage":24}`. No spacing fix needed.
3. 850 x 600 added to `tests/st-shortcuts-layout.spec.ts` (new case "ST-4: the Shortcuts tab lines up with the other tabs at 850 x 600"). Pictures in `v7/ST-4/st-shortcuts-layout-ST-4-t-accc9-the-other-tabs-at-850-x-600/`: `shortcuts-closed-850-light.png`, `shortcuts-closed-850-dark.png` (Settings > Shortcuts, groups closed: filter label in the label column, field and the boxed Save/Load in the controls column -- yes, seen in the light one), `shortcuts-edit-850-light.png`, `shortcuts-edit-850-dark.png` (Edit open: Undo and Redo keys end at the same x as Keep as fragment's, Change boxed, Reset quiet -- yes, seen in the dark one).
4. Fresh E2E after the last edit (log `v7/ST-4-logs/repair-e2e.log`, 17:49-17:53 local):
   `scripts/test-slot.sh "ST-4" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/st-shortcuts-layout.spec.ts tests/shortcuts.spec.ts tests/my-keys.spec.ts tests/cb-shortcuts-status.spec.ts tests/my-settings-rows.spec.ts tests/my-settings-tabs.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/ST-4'`
```
  7 skipped
  88 passed (2.7m)
```
   88 = st-shortcuts-layout 4 + shortcuts 16 + my-keys 4 + cb-shortcuts-status 1 + my-settings-rows 27 + my-settings-tabs 36; 7 skipped = rows 3 + tabs 4, as BASELINE.
5. Nit: the Reset all `<button>` in `src/settings/ShortcutsSettings.tsx` indented one level (whitespace only).

Other checks after the last edit: TSC `npx tsc -b`: no output, exit 0. BUDGET: `Tests 3 passed (3)`. GUARDS: `Tests 33 passed (33)`. Strict test tsc on tests/st-shortcuts-layout.spec.ts, tests/my-settings-tabs.spec.ts: no error; on tests/my-settings-rows.spec.ts one error, `(568,27) TS2345 'SVGElement | HTMLElement'` in the AP-8 pictures test (`all[all.indexOf(el) - 1].focus()`), which is line 565 of the committed HEAD file, far from my hunks (`git diff -U0` hunks at 143-287): a base-tree error, not fixed, told to reviewer and coordinator.

## Progress
Done: all five rejection items plus the three same-spec breaks; E2E 88/7. Next: `done`, msg w1-rev-c. Files (all uncommitted edits): src/settings/ShortcutsSettings.tsx, src/settings/shortcuts-settings.css (unchanged by repair), tests/my-keys.spec.ts (unchanged by repair), tests/shortcuts.spec.ts (clean), tests/st-shortcuts-layout.spec.ts, tests/my-settings-rows.spec.ts, tests/my-settings-tabs.spec.ts, notes/ST-4.md.

## Progress (w1c-opus-a, second repair, 2026-12-15 00:10 EST; superseded by Repair 2 below)
- Claimed T925 after w1-rev-d's second rejection. Edits made: `src/settings/ShortcutsSettings.tsx` (filter row and Save/Load row wrapped in one `div.stack.gap-3` inside the section's gap-4 stack); `tests/my-settings-rows.spec.ts` (Shortcuts header test: rows also found one level down in that stack; filterToButtons 16 -> 12).
- Running: TSC/BUDGET/spec tsc; E2E of the seven specs (log `v7/ST-4-logs/repair2-e2e.log`).
- Next: pictures check, Repair 2 section, done.
- Paths: ShortcutsSettings.tsx uncommitted edits; my-settings-rows.spec.ts uncommitted edits; shortcuts-settings.css unchanged by this repair; other registered specs unchanged by this repair.

## Repair 2 (w1c-opus-a, after w1-rev-d's second rejection 2026-12-14T23:21Z)
Exactly the two items listed; nothing else changed.
1. Product: in `src/settings/ShortcutsSettings.tsx` the filter row and the Save/Load row now sit together in one `<div className="stack gap-3">` inside the section's `stack gap-4` (layout primitives only; no margin; `shortcuts-settings.css` untouched, BUDGET still 4 for it). The Save/Load row is now 12 below the filter row, like every other Settings row; it stays 16 above the first group. In `tests/my-settings-rows.spec.ts`, "the Shortcuts header is spaced by the layout primitives": `filterToButtons` 16 -> 12, and its row query also takes rows one level down in that stack (`:scope > .settings-field, :scope > .stack > .settings-field`), which the wrapper makes necessary; all other expected numbers unchanged and met. `tests/layout-invariants.spec.ts` not edited.
2. E2E of the seven specs (log `v7/ST-4-logs/repair2-e2e.log`):
   `scripts/test-slot.sh "ST-4" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/st-shortcuts-layout.spec.ts tests/shortcuts.spec.ts tests/my-keys.spec.ts tests/cb-shortcuts-status.spec.ts tests/my-settings-rows.spec.ts tests/my-settings-tabs.spec.ts tests/layout-invariants.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/ST-4'`
```
Running 148 tests using 3 workers
  5 failed
    tests/layout-invariants.spec.ts:441:3 > slots (T2, T3) > T11: slots stay 24 x 24 on the Projects page and with a split open
    tests/layout-invariants.spec.ts:597:5 > ... MN-18: Capture quote with nothing filled in keeps its buttons disabled and in view at 2560 x 1415 / 1240 x 840 / 862 x 682 / 850 x 600
  13 skipped
  130 passed (5.3m)
```
   - The rejection's case passes: `T6: every Settings row is 32 tall, 12 apart, with one label column and one control column` (log line 173); its rows log now gives the Shortcuts Save/Load row `"gapAbove":12` (was 16).
   - Every case of the six ST-4 specs passed: 95 = st-shortcuts-layout 4 + shortcuts 16 + my-keys 4 + cb-shortcuts-status 1 + my-settings-rows 27 (+3 skipped) + my-settings-tabs 36 (+4 skipped). layout-invariants: 53 cases now (BASELINE 39 passed + 6 skipped; other cards have since added cases, MN-18's four among them), 6 skipped as BASELINE, 42 passed, 5 failed.
   - The 5 failures are not this card's (no Settings, no Shortcuts in them): T11 clicks "Open Opening beside" and no `.split-pane-header` appears; MN-18's four Capture-quote cases fail on `strict mode violation: locator('.source-item').filter({ hasText: 'Lamps and Ledgers' }).getByText('0 footnotes, 0 quotes') resolved to 2 elements`. Both passed in MN-18's own run (18:00) and at GATE-0; they fail now from other cards' work in progress in the shared tree (split view / Research source rows). `tests/layout-invariants.spec.ts` is unowned on the board right now. Not called a regression; recorded for the coordinator.
   - Pictures re-taken (same spec, same names), `node_modules/.cache/personal-word-beta/v7/ST-4/st-shortcuts-layout-ST-4-t-*/shortcuts-{closed,edit}-<2560|1240|862|850>-<light|dark>.png`. Looked at `shortcuts-closed-1240-light.png`: the filter field ends at y 326 and the Save/Load row starts at y 338, so the closed tab's filter-to-Save gap is 12 and now matches the other tabs' row gap; Save/Load still in the controls column; Reset all still under it.
   - Other checks after the edit: TSC `npx tsc -b` no output; BUDGET `Tests 3 passed (3)`; strict test tsc on tests/my-settings-rows.spec.ts: only the base-tree error already recorded (`(568,27) TS2345`, AP-8 pictures test), none in the changed lines.
