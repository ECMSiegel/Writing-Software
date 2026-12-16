# KB-1 -- Focus moved by a key shows its ring (T845)
Owners in turn: w1-opus-b (spec, helper, recorder), w1b-codex-a (step 5 wiring; its browser run never started), w1c-opus-a (take-over: cause found, fix, all runs). State: CLAIMED.

## Cause (investigated)
- Show formatting bar (Cmd+Opt+T): `focusToolbarNow` called a plain `.focus()`; the Mac's web view gives a script focus after a modifier chord no `:focus-visible`, so no ring. `focusByKey` asks for it (`focusVisible: true`).
- Customise toolbar, Option+Down: asking for the ring was not enough. A probe (Chromium and WebKit, identical) logged two focus calls on the moved row: first a plain `focus()` while the row was not active (React's commit putting focus back on the node it moved), then the app's next-frame `focusByKey` call while the row was already active -- a no-op: no ring and no scroll into view. Engine check on fresh buttons: `focus({focusVisible:true})` gives `:focus-visible` in both engines, plain `focus()` does not. So the option works; the second call simply landed on the focused element.

## What changed
- `src/components/focusByKey.ts` (new): focuses with `focusVisible: true`, keeps `preventScroll`; an element that already has focus without its ring is blurred first so the call takes effect (fixed in the helper, so later KB cards using it get the same).
- `src/components/focusByKey.test.ts` (new): 5 cases -- "asks for the keyboard ring", "keeps preventScroll", "does nothing without an element", "blurs an element that already has focus without its ring, then focuses it with the ring", "does not blur an element whose focus already shows the ring".
- `src/editor/useFocusBarReveal.ts`: `focusToolbarNow` uses `focusByKey` (w1b-codex-a's edit, kept).
- `src/toolbar/CustomiseToolbar.tsx`: the refocus after Option+Up/Down uses `focusByKey` (w1b-codex-a's edit, kept).
- `tests/helpers/focusCalls.ts` (new, w1-opus-b): records focus calls and their options.
- `tests/kb-focus-ring.spec.ts` (new, w1-opus-b; w1c-opus-a made (d) poll, since the refocus runs on the next frame, as (b) already did). Cases: "(a) Show formatting bar: the focused button has the keyboard ring", "(b) Customise toolbar: after Option+Down the moved row is focused with the keyboard ring", "(c) the focus calls after the chord and after Option+Down ask for the ring", "(d) Customise toolbar: a row moved down from near the bottom of the visible list stays wholly in view with its ring", "SHOTS: the ring after the chord and after Option+Down, Plain palette", "... Color palette".

## Fail-first
- Before any product edit (w1-opus-b, Dec 14 16:24-16:25; its log was later overwritten by w1b-codex-a's EPERM run, the Playwright output folders survive as `v7/KB-1-ff` and `v7/KB-1-ff-wk`): (b), (c), (d) failed in Chromium and WebKit; (a) passed in both (Chromium and Playwright's WebKit both draw a ring after a key; only the native Mac web view needs the option, which (c) proves by the call's argument).
- After codex's wiring only (`KB-1-logs/e2e-after.log`, `webkit-after.log`): (c) passes; (b) and (d) still fail in both engines.
- The helper fix's own fail-first (`KB-1-logs/fail-first-helper.log`: built with the old helper, helper restored before the tests ran): (b) FAIL, (d) FAIL with polling -- `2 failed`.
- Unit: the old helper (scratch copy, `vitest --root`) -> `Tests 1 failed | 4 passed (5)` ("blurs an element that already has focus...").

## Checks (after the last edit)
- TSC `npx tsc -b` (re-run 02:45 EST, after FX-3's types fix #4562): no output, exit 0. Earlier run: one error, not this card's: `src/export/typst/data.ts(154,7): error TS2322: Type '"png" | "jpg"' is not assignable to type '"png" | "jpeg"'` (another card's uncommitted edit). No error in a KB-1 path; spec strict tsc on kb-focus-ring.spec.ts, focusCalls.ts, focusByKey.test.ts: clean.
- UNIT `npm test -- src/components/focusByKey.test.ts`: `Test Files 1 passed (1) / Tests 5 passed (5)`.
- RATCHET `npm test -- src/fileSize.test.ts`: `Test Files 1 passed (1) / Tests 2 passed (2)`.
- GUARDS: `Test Files 3 passed (3) / Tests 33 passed (33)`.
- E2E (`KB-1-logs/e2e-final.log`, the card's list): `41 passed (50.2s)`, 0 skipped, 0 failed = kb-focus-ring 6 (new) + my-toolbar 4 + shortcuts 16 + writing-aids 15 (BASELINE 4/16/15, 0 skipped).
- WEBKIT (same log, after step 5 and the fix): `browser: webkit`; browser identity + kb-focus-ring 6 -> `7 passed (31.8s)`. Before step 5: (b), (c), (d) failed (`v7/KB-1-ff-wk`).

## Pictures (`node_modules/.cache/personal-word-beta/v7/KB-1/kb-focus-ring-SHOTS-*/`)
`chord-<Plain|Color>-<light|dark>-<size>.png` (formatting bar right after Cmd+Opt+T) and `option-down-<Plain|Color>-<light|dark>-<size>.png` (Customise toolbar list right after Option+Down), at 2560x1415, 1240x840, 862x682, 850x600. Question: "Which control has the ring right after the chord, and is the moved row's ring whole?" Looked at: chord Color dark 1240 -- the zoom control (the bar's first enabled control; undo/redo are disabled) has the ring; option-down Plain light 1240 -- "Zoom", moved down one, has a whole ring round the row. (The earlier run's option-down pictures had no ring: the defect.)

## Card / code differences
- The card's step 5 (pass `focusVisible`) alone did not fix Option+Down: the refocus was a no-op on an already focused row. Fix placed in `focusByKey` (blur first when focused without a ring). A blur/focus pair fires blur/focus events on that row; nothing listens to them there.
- (a) cannot fail first in either test browser; (c) is the proof for the chord.

## Mac-only check
1. In a project, caret in the text, press Cmd+Opt+T: the first enabled formatting-bar control shows its 2 px ring at once.
2. Settings > Writing > Customise toolbar: click a row's handle, press Option+Down: the moved row shows its ring at once and stays in view. (CLAIMED: Chromium and Playwright WebKit only.)

## Document lines
None.

## Progress (w1c-opus-a, take-over, 01:40 EST)
- Found on disk: w1-opus-b's spec, helper, `focusByKey` + test (16:19); w1b-codex-a's step 5 (both call sites use `focusByKey`, 01:17). Codex's browser run never started (EPERM on port 1420) and its log overwrote w1-opus-b's `KB-1-logs/failfirst.log`; w1-opus-b's before-fix Playwright output folders survive (`v7/KB-1-ff`, `v7/KB-1-ff-wk`, 16:24-16:25, product files untouched then).
- Static checks now: TSC clean; UNIT 3/3; RATCHET 2/2; GUARDS 33/33 (`KB-1-logs/static.log`).
- Running: E2E (Chromium) `KB-1-logs/e2e-after.log`, then WEBKIT `KB-1-logs/webkit-after.log`.
- Paths: useFocusBarReveal.ts, CustomiseToolbar.tsx: uncommitted edits (codex, kept); focusByKey.ts/.test.ts, focusCalls.ts, kb-focus-ring.spec.ts: new, uncommitted (w1-opus-b); notes: this file.

## Progress (w1c-opus-a, 02:00 EST)
- After step 5 (codex's wiring), Chromium (`KB-1-logs/e2e-after.log`): (a) pass, (b) FAIL, (c) pass, (d) FAIL, SHOTS pass; other specs pass (`2 failed / 39 passed`). WebKit (`KB-1-logs/webkit-after.log`, `browser: webkit`): the same, `2 failed / 5 passed`. Only (c) changed.
- Hypothesis: the refocus is a no-op because the moved row never lost focus (React moved its sibling), so neither the ring nor the scroll-into-view happen. Running a temporary probe (appended to the spec, to be removed) in Chromium then WebKit: logs `KB-1-logs/probe-chromium.log`, `probe-webkit.log`.

## Progress (w1c-opus-a, 02:10 EST)
- Probe (`KB-1-logs/probe.log`, Chromium and WebKit identical): after Option+Down the moved row gets a plain `focus()` (wasActive=false, no option; React's commit restoring focus to the node it moved) and only then the app's `focusByKey` call (wasActive=true, `{"focusVisible":true}`, visibleAfter=false): a no-op on the already focused row. Engine check on fresh buttons: `focus({focusVisible:true})` -> `:focus-visible` true; plain `focus()` -> false; again with the option after blur -> true. Both engines honour the option; the card's stop condition does not apply.
- Fix in the helper (so later KB cards that use it get it too): `focusByKey` blurs an element that already has focus without its ring, then focuses it with the ring. Two unit cases added. Probe removed from the spec.

## Progress (w1c-opus-a, 02:30 EST)
- Unit fail-first: the old helper (scratch copy, `vitest --root`) fails "blurs an element that already has focus without its ring, then focuses it with the ring" (`1 failed | 4 passed`); with the fix 5/5.
- Chromium with the fix (`KB-1-logs/e2e-fixed.log`): (b) now passes; (d) failed, `{false,false,false}`, read once right after the reorder showed, before the next-frame refocus. (d) now polls, as (b) does.
- E2E fail-first for the fix (`KB-1-logs/fail-first-helper.log`: built with the old helper, helper restored before the tests ran, `cmp` checked): (b) FAIL, (d) FAIL (polling) -- `2 failed`.
- TSC: `src/export/typst/data.ts(154,7): error TS2322` ('"jpg"' not assignable) -- another card's uncommitted edit (FX-3 area), not a KB-1 path.
- Running the final Chromium + WebKit acceptance: `KB-1-logs/e2e-final.log`.
