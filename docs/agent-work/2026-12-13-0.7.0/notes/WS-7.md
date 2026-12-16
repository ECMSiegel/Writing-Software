# WS-7 notes (w1d-opus-q) -- CLAIMED, not verified

## What changed
- `src/app/Topbar.tsx`: the header measures its own width (ResizeObserver, state only, nothing saved). Under 520 px (W11, `COMPACT_BELOW`) Snapshot's word goes into a `.visually-hidden` span (icon shows), and the button is wrapped in `<OverflowTip label="Snapshot" always={compact}>`; it has `aria-label="Snapshot"`, so its name never changes. The section name button (`.breadcrumb-title`) is wrapped in `<OverflowTip label={item.title}>` and its `title` attribute is gone (its `aria-label` "Rename section" stays). Both are always wrapped (only `always` changes), so a resize never remounts a focused button.
- `src/export/ExportMenu.tsx` (registered with `files add`; Export's trigger is inside ExportMenu, and a wrapper outside would also hold the inline export popover, so the tip would show while moving through the menu): new `compact` prop. The trigger has `aria-label="Export"`, is wrapped in `<OverflowTip label="Export (⇧⌘E)" always={compact}>`, its word is visually hidden when compact, and its `title` is dropped when compact only (so a native title does not show beside the tip; the tip carries the shortcut instead).
- `src/styles.css`: not changed (step 4 not needed: `.breadcrumb-title` already has `overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0`).
- New `tests/ws-topbar.spec.ts` (13 cases): "(a) 850 x 600 with Research: ..." and "(a) 850 x 600 with Research, sidebar brought back by hand: ..."; "(b) under 520 px Snapshot and Export are icons with their names, and each shows its name in a tip on keyboard focus"; "(b) at 1240 x 840 without Research the words stay and no tip shows"; "(c) a cut two-sentence section name shows whole in a tip on keyboard focus"; "WS-7 shots <size> <scheme>" x 8.

## Card says / code says (Decision 9)
- Card (b) is written for 850 x 600 with Research. Code: there the top bar is 587 px wide (WS-1 tucks the sidebar), so it is not under 520 and Snapshot and Export keep their words. The bar is under 520 px only with the sidebar brought back by hand beside Research (about 320 px). The (b) test uses that state; (a) covers both states as the card says.
- Stop-and-ask conditions: not met. (a) passes with the sidebar brought back by hand once the buttons are compact (the name shows "The harb…"); before the change the name had 0 px there (fail-first below). At 862 x 682 with Research the bar is about 600 px, so the 520 threshold does not apply there and does not cut the name.

## Fail-first (untouched product files, first version of the spec; log `node_modules/.cache/personal-word-beta/v7/WS-7-logs/failfirst.log`)
```
  ✓  1 (a) 850 x 600 with Research: ...
  ✘  2 (a) 850 x 600 with Research, sidebar brought back by hand: ...   Error: at least one character of the name shows  Expected: >= 8  Received: 0
  ✘  3 (b) under 520 px ...   Error: the top bar is under 520 px here  Expected: < 520  Received: 587   (led to the card/code note above)
  ✓  4 (b) at 1240 x 840 without Research ...
  ✘  5 (c) a cut two-sentence section name ...   Error: no native title beside the tip  Received: "Rename section"
  3 failed, 2 passed
```
(b) in its final form (sidebar brought back), with the change disabled (`COMPACT_BELOW = 0`, edited back after; log `WS-7-logs/failfirst-b.log`):
```
  ✘  1 (b) under 520 px Snapshot and Export are icons ...   Error: Snapshot shows its icon only  Expected: <= 32  Received: 77.390625
  1 failed
```

## Checks
1. TSC `npx tsc -b`: exit 0, no output. Test typecheck (brief's command) on `tests/ws-topbar.spec.ts`: exit 0, no output.
2. BUDGET + GUARDS + PINNED `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/export/chicagoUnchanged.test.ts`: `Test Files 5 passed (5)  Tests 48 passed (48)`.
   `git status --short src/export/__snapshots__`: ` M src/export/__snapshots__/chicagoUnchanged.test.ts.snap` -- not this card's (ExportMenu's change is the button only; the Chicago test passes); FX-9's reviewed snapshot change is the allowed one in this wave, the coordinator should confirm the diff is FX-9's.
3. E2E (the card's command, log `WS-7-logs/card-e2e.log`, output `v7/WS-7`):
```
Running 57 tests using 3 workers
  57 passed (1.2m)
```
   Per file: ws-topbar 13 passed (new); sidebar-rename 4 [BASELINE 4]; research 20 [20]; fp-export-popover 20 [17; cases added since by other cards]. Nothing skipped, nothing failed.

## SHOTS (Decision 8) -- `node_modules/.cache/personal-word-beta/v7/WS-7/ws-topbar-WS-7-shots-<w>-x-<h>-<scheme>/ws7-<w>x<h>-<scheme>-<name>.png`
Question: "Does the top bar show the section name (cut with …) and keep Snapshot and Export inside the window, with their names in a tip when they are icons only?" Start: a new project whose section is named with two sentences, Research opened from the sidebar.
Each of 2560 x 1415, 1240 x 840, 862 x 682, 850 x 600, light and dark: `research-rest`, `focus-snapshot`, `focus-export` (keyboard focus). At 862 and 850 also, with the sidebar brought back by hand (the compact bar): `hand-back-rest`, `hand-back-focus-snapshot`, `hand-back-focus-export`, `hand-back-focus-name`. 40 pictures.
Looked at: 850 dark research-rest (name "The harbour lamps were…", Snapshot and Export with words, inside the window: yes); 850 light hand-back-focus-export (name "The harb…", Snapshot and Export icons only, Export's tip "Export (⇧⌘E)" under its button: yes). The rest not looked at one by one.

## Mac-only check
In the Mac app at 850 x 600 with Research open, bring the sidebar back with the top bar's sidebar button: Snapshot and Export show icons only; Tab to each shows its name in a tip; hovering half a second shows it too; Tab to the cut section name shows the whole name.

## Document lines
"At the smallest windows Snapshot and Export show icons with their names on hover and focus" (docs not registered on this card; for the docs card).

## For the owner
- The icons-only bar appears only with the sidebar brought back beside Research at the smallest windows (the bar is otherwise over 520 px at 850 x 600 with Research).
- Compact Export's tip reads "Export (⇧⌘E)" (its old native title, which is dropped while compact).
