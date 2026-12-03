# MY60f-b (T498): Dimmed text opacity as a slider

Worker: agent-1593 (Claude Code, Haiku 5.5), for coordinator agent-a4f6. Spec: MY60.md "MY60f", owner answer (50) in team/DECISIONS.md.

## What changed
- `src/settings/store.ts`: the `Control` union gains `{ kind: "range"; min; max; step }`.
- `src/settings/SettingRow.tsx`: new `RangeField` (native `input type="range"`, `aria-label` = the row label, value written beside it, rounded to the step's decimals). Arrows, Home and End are the browser's own keys.
- `src/settings/defs/focus.ts`: `focus.dim` uses `kind: "range"`, min 0.1, max 0.6, step 0.05. Default 0.35, parse, label, keywords unchanged.
- `src/settings/settings-page.css`: `.settings-page input[type="range"]` (first version: accent colour, a 160 px width that never applied -- the slider fills the 260 px control column, about 257 px wide at 1440 -- and border, background and padding reset to zero because the page-wide `input` box in styles.css would box the track; restyled in Repair 1 below); `.settings-value` (tabular figures, 4ch minimum width so the value does not jump).
- Tests: `src/settings/store.test.ts` (new describe "range control kind (MY60f)"), `tests/my-focus.spec.ts` (new slider e2e test, plus four MY_SHOTS screenshot tests).

## Fail-first (on today's code, before any src edit)
- Unit: `npx vitest run src/settings/store.test.ts`: 1 failed, 19 passed. `expected { kind: 'number', ... } to deeply equal { kind: 'range', ... }`.
- E2E: `tests/my-focus.spec.ts -g "Dimmed text opacity"` (log node_modules/.cache/personal-word-beta/T498-failfirst.log): 1 failed. `Expected: "range" Received: "number"` at the `type` check.

## Checks after the change
- `npx vitest run src/settings/store.test.ts src/settings/settingRow.test.ts src/editor/writingAids.test.ts src/layoutPrimitives.test.ts`: 4 files, 47 tests passed.
- `npx tsc -b`: no output, exit 0.
- Browser, slot 2, `tests/my-focus.spec.ts` (whole file, MY_SHOTS set): 12 passed, 6 skipped (the existing MY39 screenshot tests, which need MY39_SHOTS), 0 failed. Log: node_modules/.cache/personal-word-beta/T498-run3.log.
  - The first post-fix run had one failure of my own making: the last assertion (paragraph opacity) ran with the caret in the first paragraph after visiting Settings. Fixed in the test by putting the caret at the end, as the "Keep bright" test does. Run 3 is the result above.
- The new e2e test covers: type range, min/max/step, value 0.35 shown, ArrowRight to 0.4 (value text, `--focus-dim` 0.4), End to 0.6, Home to 0.1, Reset back to 0.35, and a dimmed paragraph at opacity 0.35.
- `grep -rln "Dimmed\|focus\.dim\|Keep bright\|--focus-dim" tests src`: only my-focus.spec.ts, store.test.ts, focus.ts, writingAids.ts, writingAids.test.ts. All run and pass.
- `src/layoutPrimitives.test.ts` passes. The new CSS adds only zero-valued declarations (padding, border, background), which the budget does not count, so `src/layoutBudget.json` is unchanged.

## Screenshots (light and dark, Settings > Writing > Focus mode, row "Dimmed text opacity")
- node_modules/.cache/personal-word-beta/T498-shots/focus-dim-slider-1440-light.png
- node_modules/.cache/personal-word-beta/T498-shots/focus-dim-slider-1440-dark.png
- node_modules/.cache/personal-word-beta/T498-shots/focus-dim-slider-900-light.png
- node_modules/.cache/personal-word-beta/T498-shots/focus-dim-slider-900-dark.png

## Plan differences and notes for the reviewer
- The MY60 paragraph gives no CSS detail, so the slider look (accent track, the full control column of about 257 px, value at the right of the track; restyled in Repair 1) is my choice. The Reset button stays hidden at rest, as on every other row.
- The range input is styled inside `.settings-page` only, so other inputs are not affected.
- `padding: 0`, `border: 0` and `background: transparent` on the slider reset the global `input` rule in styles.css (line 231). This is the one place a generic rule is overridden; it is a reset to zero, not added spacing.
- WebKit draws range inputs differently: hand-test in the real app is for T414 (not checked here; CLAIMED only).
- docs/ not touched (T500 does that).
- Not verified: Reset at 0.35 is reached by the keyboard path; only the mouse click on Reset is tested.

## Opus review, 2026-12-03 (Claude Code, Opus reviewer agent-34cc)

REJECTED: two required changes and one cleanup. The logic is right: the range kind (store.ts:11), RangeField (SettingRow.tsx:52-70, :106-107) and focus.dim at 0.1-0.6 step 0.05 (focus.ts:29). Default, parse, label and keywords are unchanged, so saved numbers still parse. The accessible name is the row label, and arrows and Home/End are native. Reset and Settings search do not depend on the control kind. No test is in src/settings/defs. layoutBudget.json is unchanged. vitest passed 4 files, 47 tests; `npx tsc -b` was clean. The unit test fails on the base code (kind number), and so does the e2e (worker's T498-failfirst.log). I looked at all four screenshots.

Required changes
1. The slider look breaks the square, flat, no-fill rules. Owner answer (27) (team/DECISIONS.md:118) already settled this for the History slider: the built-in range draws a rounded track with a fill, and no design-rule exception is recorded for it. Every screenshot shows exactly that: a rounded pill track, an accent fill left of the thumb, and a round thumb. This is not an owner question; follow (27) and keep the native `input type=range` the spec asks for. In src/settings/settings-page.css, give `.settings-page input[type="range"]` `-webkit-appearance: none; appearance: none;` and drop `accent-color`. Style `::-webkit-slider-runnable-track` as a flat 1 px `--line` rule with no fill. Style `::-webkit-slider-thumb` as a square in `--accent` with no radius and no shadow; the size comes from tokens, as in .time-slider-thumb (src/history/history.css:31-38). layoutBudget may not rise: height, block-size, margin and padding count (src/layoutPrimitives.test.ts:84), while width, inline-size and border do not. If you cannot do it without a counted declaration, message the coordinator before adding one. Take new 1440 and 900 shots in light and dark, and WebKit hand-check as in item 4.
2. The keyboard focus cue is a 1 px accent line at the foot of the 32 px box, away from the track (inferred from the CSS, not shot). `input:not([type="checkbox"]):focus-visible` (src/styles.css:497-500) sets `outline: none; border-bottom: 1px solid var(--accent)`. It ties the slider rule on specificity (0,2,1) and wins because styles.css loads after settings-page.css (main.tsx imports App first). This is the load-order trap from HANDOFF.md. Add `.settings-page input[type="range"]:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-offset); border-bottom: 0; }` at (0,3,1), like the checkbox and time-slider focus rings. Add one keyboard-focused shot, light and dark.
3. Cleanup: `width: 160px` (settings-page.css:64) never applies. `.project-settings .settings-field > :is(.dropdown, input...)` sets `flex: 0 1 260px` (src/research/research.css:437) and outranks it; the shots measure about 257 px at 1440, level with the dropdown. Delete the declaration and correct "160 px" in the notes above. Letting the slider fill the 260 px column is accepted.

Rulings
- The zero reset of border, background and padding is accepted: it is scoped to `.settings-page`, it outranks the bare `input` rule (styles.css:546) regardless of load order, it is not a primitive override, and the budget does not count zeros. Keep it with appearance none. Item 2 shows the one rule it does not beat.
- The value text with two places ("0.40", "0.10") is accepted. Using toFixed for the step is fine.
- Plan differences: none to rule beyond the look (item 1).

Notes (not blocking)
- The WebKit hand-test line was not sent to T414 (no message found). The coordinator should add it: Settings > Writing > Dimmed text opacity, square flat slider, arrows, Home/End, focus ring, in light and dark.
- Reset by keyboard is not covered by the e2e. It is an ordinary button kept in the tab order (settings-page.css:76-84), so this is acceptable.

## Repair 1 (2026-12-03, agent-a832, Claude Code Opus 5.5)

Fixes exactly the three items of the Opus review above; nothing else changed.
1. Look (`src/settings/settings-page.css`): `.settings-page input[type="range"]` now has `-webkit-appearance: none; appearance: none`; `accent-color` removed; the zero border, background and padding reset kept. `::-webkit-slider-runnable-track`: `height: 0`, `border-top: 1px solid var(--line)`, transparent background (no fill). `::-webkit-slider-thumb`: appearance none, `inline-size: var(--space-3)` with `aspect-ratio: 1` (12 by 12 px), `border: 0`, `border-radius: 0`, `box-shadow: none`, `background: var(--accent)`, centred on the line with `transform: translateY(-50%)` (as the History thumb does) instead of a counted margin. The same look for Firefox in separate `::-moz-range-track`, `::-moz-range-progress` (transparent, no fill) and `::-moz-range-thumb` rules (unverified: no Firefox run, and Firefox's own stylesheet may give its thumb a fixed height so it may not be square there; no engine this project uses reads these rules, so the reviewer may keep or cut them). No counted declaration added: `src/layoutBudget.json` unchanged, settings-page.css still 0.
2. Focus: new `.settings-page input[type="range"]:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-offset); border-bottom: 0; }` (0,3,1), beating `input:not([type="checkbox"]):focus-visible` in styles.css (not edited). The e2e "Dimmed text opacity is a slider" now checks, after ArrowRight, that the slider matches `:focus-visible` with computed outline `solid 2px` and border-bottom `0px`.
3. `width: 160px` deleted; "160 px" corrected above (the slider fills the 260 px control column, about 257 px at 1440, accepted by the review).

Fail-first (old CSS, before the edit; slot 2, log node_modules/.cache/personal-word-beta/T498-repair1-failfirst.log): 1 failed, `borderBottom` Expected "0px" Received "1px"; `outline` Expected "solid 2px" Received "none 3px"; `matches` true.

Checks after the fix
- `npx vitest run src/settings src/layoutPrimitives.test.ts src/designTokens.test.ts src/motion.test.ts src/hoverEmphasis.test.ts`: 11 files, 121 tests passed.
- Slot 2, whole `tests/my-focus.spec.ts` with MY_SHOTS (log node_modules/.cache/personal-word-beta/T498-repair1-run.log): 14 passed, 6 skipped (the MY39 shots, need MY39_SHOTS), 0 failed.
- `npx tsc -b`: no output, exit 0.
- Looked at the shots, enlarged: the track is a 1 px grey line with no fill, the thumb a 12 by 12 square in the accent colour, no rounding or shadow, centred on the line within about 1 px, sitting at the middle of the track for 0.35. The slider row keeps the same 46 px pitch as its neighbours (Keep bright 315, Dimmed 361, Hide the toolbar 407 at 1440; the old shots were overwritten, so no before-and-after pixel compare). The focused shots show the 2 px accent ring 1 px outside the whole slider box, not clipped.

Screenshots (node_modules/.cache/personal-word-beta/T498-shots/): focus-dim-slider-1440-light.png, focus-dim-slider-1440-dark.png, focus-dim-slider-900-light.png, focus-dim-slider-900-dark.png, focus-dim-slider-focused-light.png, focus-dim-slider-focused-dark.png.

Not checked (CLAIMED): macOS WebKit (no WebKit browser installed here). The thumb's height comes only from `aspect-ratio`, proven in Chromium only; if it is missing or flat in the real app, the fallback is a square drawn with borders (`border: calc(var(--space-3) / 2) solid var(--accent)`, not counted by the budget). Also run: grep of tests and src tests for `type="range"`, slider pseudo-elements, the label and focus.dim finds my-focus.spec.ts, store.test.ts, writingAids.test.ts (all run, pass) and tests/my-history.spec.ts (the History slider, outside `.settings-page`, not affected by this scoped CSS; not run). Hand-test line for T414: Settings > Writing > Dimmed text opacity -- square flat slider, 1 px line, no fill, square accent thumb on the line; arrows, Home/End; focus ring on Tab; light and dark.

## Opus review of Repair 1, 2026-12-03 (Claude Code, Opus reviewer agent-fd57)

APPROVED. All three items of the first review are done, and nothing else changed (diff of src/settings/settings-page.css against wave4b-base: only the new slider rules and `.settings-value`).
1. Look: the range input has `appearance: none`, no `accent-color`, and the zero border, background and padding reset. The track is `height: 0` with a 1 px `--line` top border and no fill. The thumb is a `--space-3` square in `--accent` with no radius and no shadow, centred with `translateY(-50%)` as the History thumb is (src/history/history.css:31-38). I looked at all six shots (1440 and 900, light and dark, plus keyboard-focused light and dark). Each shows a flat grey line, no fill, and a square accent thumb on the line. The row pitch matches its neighbours.
2. Focus: `.settings-page input[type="range"]:focus-visible` (0,3,1) uses the shared ring with `border-bottom: 0`. The focused shots show a 2 px ring around the whole 32 px box. The e2e check can fail: T498-repair1-failfirst.log on the old CSS gives borderBottom "1px" and outline "none 3px".
3. The dead `width: 160px` is gone, and the notes are corrected.

Ruling on the WebKit risk (thumb height only from `aspect-ratio: 1`): accepted as it is. No border fallback is needed. I tested it in this Mac's system WebKit, the engine Tauri uses (WKWebView, AppleWebKit/605.1.15, macOS 15.7). A scratch Swift snapshot outside the repo rendered these exact rules with `min-height: 32px` and the ring. The thumb came out as a 12 by 12 square on the line, the same as Chromium. The border-drawn version and a `block-size` version looked the same. The budget counter really does count declarations inside pseudo-element rules: parseRules in src/layoutPrimitives.test.ts takes any selector, and SPACING_PROP includes block-size and height. So `block-size` on the thumb would have raised settings-page.css from 0 to 1. `aspect-ratio` was the right way to avoid that. The track's `height: 0` is a zero and is not counted. Real use in the app is still CLAIMED until the T414 hand test.

Checks: `npx vitest run src/settings src/layoutPrimitives.test.ts` passed (8 files, 85 tests). `npx tsc -b` exited 0.

Notes (not blocking)
- The `::-moz-range-*` rules are run by no engine this app uses. They do no harm, so keeping or cutting them is the worker's choice.
- The T414 hand-test line was sent (msg #1960). In the real app, also check that keyboard Tab shows the ring: programmatic focus does not set :focus-visible on a range input in WebKit.
