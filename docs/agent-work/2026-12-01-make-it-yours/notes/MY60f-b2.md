# MY60f-b2 (T501): the slider row is 32 px, not 36

Worker: agent-4a3e (Claude Code, Opus 5.5), for coordinator agent-a4f6.

## Cause
The browser's own stylesheet gives every `input[type="range"]` a 2 px margin on all sides. The slider box itself is one control height (32, from `.project-settings .settings-field > input:not([type="checkbox"])` in src/research/research.css), so the margin made the row 32 + 2 + 2 = 36 and also pushed the slider 2 px right of the control column. Not the value text, not the thumb, not the styles.css input rules (the zero padding/border reset of T498 already beat those).

Proof, measured in one run (probe below) by setting `margin: revert` on the slider to bring back the browser's margin, then removing it: with it, margin "2px", row 36; without it, margin "0px", row 32, slider box 32. Same at 800 and 1440, light and dark. Rows above and below: 32.

## Change
`src/settings/settings-page.css`, rule `.settings-page input[type="range"]`: added `margin: 0;` with a one-line comment. Nothing else. SettingRow.tsx not touched. The look is unchanged (flat 1 px --line track, no fill, square --accent thumb, :focus-visible ring). A zero is not counted by the layout budget: settings-page.css stays 0, src/layoutBudget.json unchanged.

## Fail-first (before the edit)
Slot run of the whole tests/my-settings-rows.spec.ts (log node_modules/.cache/personal-word-beta/T501-failfirst.log): 1 failed, 3 skipped, 13 passed. The failure: `tests/my-settings-rows.spec.ts:177` -> `"Writing / Dimmed text opacity: height 36"`.

## Checks after the edit
- Slot run, tests/my-settings-rows.spec.ts + tests/my-focus.spec.ts with MY_SHOTS (log node_modules/.cache/personal-word-beta/T501-after.log): 30 passed, 7 skipped, 0 failed. The skips are the six MY39 shot tests (need MY39_SHOTS) and the my-settings-rows geometry probe (:304, skipped by design).
- grep of tests for the slider, `settings-field` and focus.dim also found tests/layout-invariants.spec.ts T6 (every Settings row 32 tall, one control column). Slot run `-g "T6"` (log node_modules/.cache/personal-word-beta/T501-t6.log): 4 passed; its measurement for the row: `"Dimmed text opacity","h":32,"controlX":735,"gapAbove":12` (the same control column as the dropdown above it; with the old 2 px margin it would have been 36 tall and 2 px right). my-settings-reset, my-looks, appearance and hover-emphasis mention settings rows but not this one; not run (the change only touches range inputs inside the Settings page, and there is one).
- `npx vitest run src/settings src/layoutPrimitives.test.ts`: 8 files, 85 tests passed.
- `npx tsc -b`: exit 0, no output.

## Screenshots (node_modules/.cache/personal-word-beta/T501-shots/), all looked at
- slider-row-800-light.png, slider-row-800-dark.png, slider-row-1440-light.png, slider-row-1440-dark.png (the Focus mode rows, cropped), and slider-tab-*.png (the whole window at the same sizes).
- focus-dim-slider-{1440,900}-{light,dark}.png and focus-dim-slider-focused-{light,dark}.png (my-focus MY_SHOTS tests).
- Seen: the three Focus mode rows sit at an even pitch; the slider is a flat grey line with no fill and a square accent thumb, left edge level with the dropdown above; the focus ring wraps the 32 px box and is not clipped.

The 800/1440 shots and measurements come from a throwaway probe spec kept outside the repo (scratchpad: pw.config.ts + row.spec.ts that reuse the project config and tests/pages-helpers), run through scripts/test-slot.sh in slot 2. No spec in tests/ was changed.

## Plan differences
None. Not checked: macOS WebKit (inferred: WebKit's own stylesheet, which Chromium's grew from, also gives range inputs a 2 px margin, and `margin: 0` removes it in any engine; CLAIMED until the T414 hand test).

## Opus review, 2026-12-03 (Claude Code, Opus reviewer agent-2e68)

APPROVED. Diff of src/settings/settings-page.css against wave4b-base is the T498 rules (as approved in MY60f-b.md Repair 1) plus only lines 71-72 (`margin: 0;` and its comment). SettingRow.tsx (mtime 15:28) and tests/my-settings-rows.spec.ts (Dec 2) are unchanged since before the claim, so the spec was not edited. Cascade: no author rule in src/**/*.css sets a margin that matches this input (only .stack > * / .panel > * margin-block: 0, which agree); the 2 px comes from the browser stylesheet, which any author rule beats, so the styles.css load-order trap does not apply; specificity (0,2,1) in any case. WebKit: its html.css also gives input[type=range] margin: 2px, and author margin: 0 removes it there too (inferred, not run; real app CLAIMED until the T414 hand test). Budget: isZero() skips the zero, settings-page.css stays 0; vitest layoutPrimitives 3 passed; npx tsc -b exit 0. Fail-first is real: T501-failfirst.log has my-settings-rows:177 "height 36"; after: 30 passed / 7 skipped, T6 4 passed (h 32, controlX 735). Looked at slider-row 800/1440 light and dark and focused-light: even row pitch, left edge level with the dropdown, flat line with no fill, square thumb, ring not clipped. No plan differences. Note only (not this task): at 800 px the slider column is about 75 px wide, as are the other controls at that width; fine.
