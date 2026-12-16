# WS-6 -- The active pane's title is bold (worker w1-haiku-a)

## What changed
- `src/styles.css`: one new rule after `.split-pane[data-focused] .split-pane-header`: `.split-pane[data-focused] .split-pane-title { font-weight: 700; }`. Colour is already `--text` on the focused header and `--muted` on the others, so the title inherits it.
- `tests/ws-active-pane.spec.ts` (new): cases (a) to (g) from the card, plus (h) that writes the picture set.

## Specs found
None beyond the registered spec.

## Fail-first (untouched tree, CSS not yet changed)
Run 2 (after fixing a fixture name clash; run 1 log kept as `fail-first-attempt1-fixture-name-clash.log`, all seven failed on a strict-mode locator error, not on the product):
- (a) FAIL: weight 400 on the focused title (expected 700)
- (b) FAIL: same weight error after the swap
- (c) pass, (d) pass, (e) pass (top bar, Bold state and footer follow focus)
- (f) FAIL on the weight check (expected: the bold title is missing)
- (g) fixture-side selector error in run 2 (matched two panes); fixed afterwards, then passes with the CSS change.
Logs: `node_modules/.cache/personal-word-beta/v7/WS-6-logs/fail-first.log`.

## Checks (after the CSS change)
- Types: `npx tsc --noEmit ... tests/ws-active-pane.spec.ts` -> no output, exit 0.
- BUDGET: `npm test -- src/layoutPrimitives.test.ts` -> Tests 3 passed (3). No number raised.
- GUARDS: `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts` -> Tests 33 passed (33).
- E2E (slot 2, log `v7/WS-6-logs/e2e.log`): `tests/ws-active-pane.spec.ts tests/split-view.spec.ts tests/my-third-pane.spec.ts` -> 46 passed, 4 skipped (the 4 skips are my-third-pane's shot cases, matching BASELINE: my-third-pane 11 passed / 4 skipped; split-view 27 passed / 0 skipped; ws-active-pane 8 passed).
- New cases in ws-active-pane: (a) to (h), all pass.

## Pictures (card SHOTS)
Written by case (h) into `node_modules/.cache/personal-word-beta/v7/WS-6/ws-active-pane--h-pictures-.../`:
- 2560x1415, 1240x840, 862x682; light and dark; focus left and focus right. Two panes, "Alpha" and "Bravo".
- One picture read by the worker: 1240x840 light, focus left: "Alpha" bold and dark, "Bravo" regular and muted.
- NOT done: the card's "Plain and Color" pair and a separate "at rest" picture (no focus). 850x600 not shot.
- Not a Mac check: the Mac app was not opened.

## Mac-only check
- Mac app: open a project, Cmd+click a second section to split, click into each pane; the focused pane's title is bold, the other is regular grey; the header height does not move.

## Document lines
- Split view: the active pane's title is bold in the normal colour; the others regular and muted; no underline (owner decision 12).

## Card vs code
None.

## Repair (w1-opus-repair-a, after rejection by w1-rev-a 2026-12-14T19:52)
Repaired exactly the two items listed. No product code changed (`src/styles.css` untouched by the repair).

### 1. Three panes at 1800 x 1000
- New case in `tests/ws-active-pane.spec.ts`: **"(i) three panes at 1800 x 1000: one bold title, it moves with each click, and the headers stay still"**. Opens Opening, Cmd+click Two, Cmd+click Three (as tests/my-third-pane.spec.ts does), then: (a) exactly one title at weight 700 in `--text` (the focused right pane) and the other two at 400 in `--muted`; (b) clicks into left, middle, right in turn and checks after each that the bold title is on that pane only (weight and colour of all three); (c) after each click every header's height and every close button's x are within 0.5 px of the first measure.
- Fail-first: the product CSS was NOT reverted (shared tree). A temporary line in case (i) injected `.split-pane[data-focused] .split-pane-title { font-weight: 400 !important; }` (imitates the untouched tree), run once through slot 2, then removed by hand (`grep -c FAIL-FIRST` -> 0). Log `v7/WS-6-logs/repair-fail-first.log`:
```
  ✘  1 tests/ws-active-pane.spec.ts:197:1 › (i) three panes at 1800 x 1000: one bold title, it moves with each click, and the headers stay still (7.0s)
    -     "weight": "700",
    +     "weight": "400",
  1 failed
```

### 2. Pictures: Color palette and 850 x 600
- Case (h) renamed **"(h) pictures of two panes, Plain and Color, light and dark, focus left and right"**: for each palette (set in Settings > Appearance > Palette, then Settings closed) at 2560 x 1415, 1240 x 840, 862 x 682 and 850 x 600, light and dark, focus left and focus right (a click into that pane's editor): 32 pictures `ws6-<Plain|Color>-<w>x<h>-<light|dark>-focus-<left|right>.png` in `node_modules/.cache/personal-word-beta/v7/WS-6/ws-active-pane--h-pictures-0e441-d-dark-focus-left-and-right/`.
- Question for each: "Which pane takes the next word?" Starting state: project "Active pane shots", Alpha left, Bravo right. Answers from the pictures I opened:
  - Color 850x600 light, focus left: Alpha bold and dark, Bravo regular grey -> Alpha (top bar says Alpha). Both titles readable at 850.
  - Color 850x600 dark, focus right: Bravo bold and white, Alpha regular grey -> Bravo.
  - Color 2560x1415 dark, focus left: Alpha bold white, Bravo regular grey -> Alpha.
  - Plain 850x600 light, focus right: Bravo bold dark, Alpha regular grey -> Bravo.
  - The remaining 28 follow the same pattern by file name (not all opened one by one).

### Check (after the last spec edit)
E2E, slot 1, log `v7/WS-6-logs/repair-e2e.log` (16:20 local, after the doctor line was removed at ~16:14):
`scripts/test-slot.sh "WS-6" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/ws-active-pane.spec.ts tests/split-view.spec.ts tests/my-third-pane.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/WS-6'`
```
  ✓  21 tests/ws-active-pane.spec.ts:197:1 › (i) three panes at 1800 x 1000: one bold title, it moves with each click, and the headers stay still (4.9s)
  ✓  24 tests/ws-active-pane.spec.ts:249:1 › (h) pictures of two panes, Plain and Color, light and dark, focus left and right (10.6s)
  4 skipped
  47 passed (2.0m)
```
47 = the earlier 46 + the new case (i); the 4 skips are my-third-pane's shot cases, as in BASELINE. ws-active-pane: 9 cases (a)-(i), all passed.
- Test-file tsc (strict, per brief) on tests/ws-active-pane.spec.ts: no output, exit 0.
- BUDGET (16:15): `Tests 3 passed (3)`. GUARDS (16:15): `Tests 33 passed (33)`. No product file changed by the repair.

## Progress
Done: both rejection items; checks green. Next: `done`, msg w1-rev-c. Files: src/styles.css uncommitted edits (from the first worker, unchanged by repair); tests/ws-active-pane.spec.ts uncommitted edits (new file); notes/WS-6.md uncommitted edits.
