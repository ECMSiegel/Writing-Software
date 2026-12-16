# WS-3 -- "Fit n%" where the zoom is shown (T978, w1d-opus-n)

## State: in review (was blocked on the Stop-and-ask, Q080; coordinator ruled option (c))

## Base for the reviewer (Decision 3)
`cmp` before my first edit (2026-12-15 17:2x): every file this card changes equalled its latest approved copy.
- `src/editor/FormatBar.tsx` = `notes/approved/WS-2/src/editor/FormatBar.tsx`
- `src/editor/WriterShell.tsx` = `notes/approved/WS-2/src/editor/WriterShell.tsx`
- `src/toolbar/core.ts` = `notes/approved/FX-21/src/toolbar/core.ts`
- `src/components/Dropdown.tsx` = `notes/approved/KB-4/src/components/Dropdown.tsx`
- `src/toolbar/groups/zoom.tsx`: no approved copy, unchanged in git status; HEAD is the base.
- `src/editor/editor.css` (added after the ruling) = `notes/approved/TB-7/src/editor/editor.css` (cmp: same before my edit, 18:2x).

## What changed (steps 2 to 4, as the card says)
- `src/toolbar/core.ts`: `ToolbarContext.fitScale: number` with the Interfaces doc comment.
- `src/editor/FormatBar.tsx`: prop `fitScale`, put into the `t: ToolbarContext` it builds.
- `src/editor/WriterShell.tsx`: passes `fitScale={layout.mode === "pages" ? fitScale : 1}` to `FormatBar` (the guard keeps "1 outside Page view" true even for the frame before `usePaneScale` resets the state).
- `src/components/Dropdown.tsx`: `triggerText?: string`, shown in `.dropdown-value` instead of the current option's label; menu, value, tick and `aria-label` unchanged.
- `src/toolbar/groups/zoom.tsx`: `triggerText = Fit ${Math.round(layout.zoom * t.fitScale)}%` when `t.fitScale < 0.995` (W7); `label="Editor zoom"` and `width={74}` kept; `className="zoom-dropdown"` (for the rule below).
- `src/editor/editor.css` (Q080 ruling, option (c)): `.writer .format-bar .zoom-dropdown .dropdown-button { padding-inline-end: 0; gap: 0; }` -- zero values only, so no layout-budget count; the trigger keeps 74 px and its 6 px start padding (text starts where it did), the chevron sits at the trigger's right edge, text room 54 px. Font family and paragraph style triggers unchanged.
- `tests/ws-fit-label.spec.ts` (new): cases (a) to (h) and SHOTS light/dark. Every reading logs the text, whether it is cut (`scrollWidth > clientWidth` on `.dropdown-value`), the focused pane's drawn paper width, the scale (drawn / (816 x zoom / 100)) and whether the sheet is clipped; the expected number is the drawn width x 100 / 816 (within 0.6), never typed.

## Fail-first (untouched `src/`, spec as first written; slot 2, build done before any `src/` edit, released 17:31:56; log `node_modules/.cache/personal-word-beta/v7/WS-3-logs/failfirst.log`)
```
WS-3 (a) 1440 Research: {"text":"100%","cut":false,"paper":745,"scale":0.913,"clipped":false,...}
  ✘ (a) ... Error: (a): Fit and a number  Expected pattern: /^Fit \d+%$/  Received string: "100%"
  ✘ (b) 1280 two writers  paper 472.98 scale 0.58  Received "100%"
  ✘ (b2) narrow pane      paper 261    scale 0.32  Received "100%"
  ✘ (b3) 2560 quarter     paper 541    scale 0.663 Received "100%"
  ✓ (c) 2560 Research     paper 816    scale 1     "100%"
  ✘ (d) spec fault: at 460 with the sidebar tucked zoom was still on the bar (fixed: the sidebar is docked first, as tests/editor-toolbar.spec.ts does)
  ✘ (e) back in Page view: Received "100%" (scale 0.913)
  ✘ (f) zoom 150 at 1440 sidebar only: paper 1122 scale 0.917, Received "150%"
  ✘ (g) 1700 three panes  paper 445    scale 0.545 Received "100%"
  ✘ (h) 850 two writers + Research: paper 204 scale 0.25 clipped true, Received "100%"
  ✘ SHOTS light/dark (wait for "Fit" at 1440)
  11 failed
  1 passed (1.4m)
```
Card predicted (a), (b), (b2), (d), (g) fail; (b3), (e), (f), (h) also failed for the real cause (they read the zoom, not the fit). (b3)'s two spec faults (a pane count after "Close right pane"; a second "Two" section) were repaired before the next run.

## After the change (slot 2, build 17:35:40, log `WS-3-logs/one.log`)
Every number is right and follows the focused pane; every "Fit n%" is cut:
```
(a) 1440 Research            "Fit 91%"  cut true  paper 745   scale 0.913
(b) 1280 two writers         "Fit 58%"  cut true  paper 472.98
(b2) narrow pane (0.25)      "Fit 32%"  cut true  paper 261;   wide pane reads "100%"
(b3) 2560 quarter            "Fit 66%"  cut true; after close "100%"
(c) 2560 Research            "100%"     cut false
(d) 460, zoom in More        "Fit 25%"  cut true  (More row, clipped sheet)
(e) continuous               "100%";   back in Page view "Fit 91%" cut true
(f) 1440 sidebar only z150   "Fit 138%" cut true  paper 1122 (z50 to z125 read the zoom, not cut)
(g) 1700 three panes         "Fit 55%"  cut true  paper 445
(h) 850 two writers+Research "Fit 25%"  cut true  clipped true (More row)
9 failed, 3 passed (the 9 fail only on "the trigger's text is whole")
```
Picture: `v7/WS-3-one/ws-fit-label-SHOTS-light-*/1440-research-rest-light.png` shows "Fit 9..." in the bar.

## Measured room (slot 2, built 17:44, released 17:47:41, log `WS-3-logs/measure.log`, case (f) only)
Text room inside the 74 px trigger: 40 px (74 - 2 x 6 padding - 8 gap - 14 chevron). Widths needed at 12 px (canvas, the trigger's own weight):
```
WS-3 (f) text widths: {"room":32,"font":"-apple-system, \"system-ui\", sans-serif","size":"12px","UI 100%":32,"UI Fit 25%":44,"UI Fit 91%":42,"UI Fit 138%":50,"UI Fit 149%":50,"Futura 100%":33,"Futura Fit 25%":42,"Futura Fit 91%":42,"Futura Fit 138%":49,"Futura Fit 149%":49}
WS-3 (f) 1440 sidebar only zoom 150: {"text":"Fit 138%","cut":true,"need":49,"room":40,...}
```
("room" 32 in the first line is the span's width while it shows "100%" and is not cut; cut, it is held at 40.) Short by 2 to 10 px in both fonts.

## Stop and ask (card: "Fit n%" is cut inside the 74 px wrapper at any zoom from 50 to 150) -- asked as `block`
Options put to the coordinator/owner:
- (a) Zoom wrapper 74 -> 84 px always: every label fits (50 px); the bar, WS-2's band and every fold point move by 10 px.
- (b) 84 px only while "Fit" shows: bar width changes as the window crosses the fit point (band and folds shift then).
- (c) Recommended: keep 74 px and the bar's width table; tighten only the zoom trigger's inside (padding 6 -> 3 px, gap 8 -> 2 px: room 52 px). Needs one rule in `src/editor/editor.css` (held now by T934 TB-7), so this card would add that path when it is free.
- (d) A shorter wording (for example "91%" in the muted colour with "Fit" only in the title) -- changes the owner's word.
Default if unanswered on the card is W7, which does not settle the cut; (f) cannot pass under it.

## For the owner
- Coordinator ruling on Q080 (2026-12-15, the owner may reverse): option (c). "Fit n%" did not fit the 74 px zoom trigger (40 px of text room; 42 to 50 px needed in System and Futura). The trigger keeps its width (so the bar, WS-2's band and every fold point are unchanged) and gives its chevron gap and end padding to the text. Pictures of the trigger at the widest and narrowest window: `2560x1415-split-quarter-focus-left-{light,dark}.png` ("Fit 66%", 2560 with the writer at a quarter) and `850x600-research-zoom-control-{light,dark}.png` ("Fit 68%", 850 x 600 with Research). Reversing it means one of options (a), (b) or (d) in Q080.

## Specs found (step 5)
The grep for "Editor zoom" on 2026-12-15 adds, beside the card's list: tests/command-palette.spec.ts (reads the trigger's text: `/100\s*%/`, `parseInt`), tests/kb-menu-chords.spec.ts, tests/mn-menu-focus.spec.ts; also run, as guards of the bar this card touches: tests/w0-writer-shape.spec.ts, tests/tb-bar-width.spec.ts, tests/ws-work-column.spec.ts. All passed unedited, so none is registered or edited. `tests/pages-helpers.ts` not edited (no listed spec failed through it). `tests/native-*.js` untouched.

## Checks (Decision 18)
- TSC `npx tsc -b`: exit 0, no output.
- GUARDS + BUDGET + RATCHET + UNIT(src/toolbar) in one call: `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/fileSize.test.ts src/toolbar`: `Test Files 7 passed (7)`, `Tests 45 passed (45)` (src/toolbar alone: 2 files, 7 tests).
- Test-file tsc (brief's command) on tests/ws-fit-label.spec.ts: no output, exit 0.
- E2E, card list + found, one slot run (slot 1, released 18:32:09, log `v7/WS-3-logs/accept.log`, output `v7/WS-3`):
  ```
  Running 155 tests using 3 workers
    4 skipped
    151 passed (4.1m)
  ```
  - Skipped: tests/command-palette.spec.ts:241 "screenshot {light,dark} {Plain,Color}" x4 = BASELINE.md's 4 for that file; every other file skipped nothing.
  - Two `✘` lines in that log are `tests/pages-zoom.spec.ts:303` FX-11 cases marked `test.fail(...)` ("System face at 14 pt", "Times New Roman at 14 pt": FX-11 cause (a), expected failures); they count as passed.
  - tests/ws-fit-label.spec.ts: 12 passed (new spec; 10 cases + 2 SHOTS). New case titles: "(a) at 1440 x 900 with Research open the trigger reads Fit 91% and its menu still ticks 100%", "(b) at 1280 x 800 with two writing panes the sidebar stays and the trigger reads Fit 58%", "(b2) two panes at 1440 x 900 with the divider at 0.25 / 0.75: the trigger reads the focused pane's own number", "(b3) closing one of two panes returns the trigger to the single pane's number (no stale fit)", "(c) at 2560 x 1415 the trigger reads 100%", "(d) where zoom sits in More, the More row shows the same Fit n%", "(e) in Continuous view the trigger reads the zoom only", "(f) the trigger's text is never cut, at every zoom from 50 to 150, with and without Research", "(g) three panes at 1700 x 1000: the trigger reads its own drawn page's Fit number", "(h) a pane below the 25% floor reads Fit 25% and its sheet is clipped", "SHOTS light: ...", "SHOTS dark: ...".
  - Readings in that run (text / need / room px): (a) Fit 91% 42/42; (b) Fit 58% 44/44; (b2) narrow Fit 32%, wide 100%, back Fit 32%; (b3) 2560 quarter Fit 66% then 100% after close; 1440 split at 0.49 Fit 66% then 100%; (c) 100%; (d) 460 in More Fit 25% 43/43; (e) continuous 100%, Page view Fit 91%; (f) sidebar only z150 Fit 138% 49/49, Research z100 Fit 91%, z125 Fit 123% 49/49, z150 Fit 128% 49/49; (g) three panes Fit 55% each; (h) 850 two writers + Research: Fit 25% in More, sheet clipped. Nothing cut anywhere.
  - Decision 17: (a) checks localStorage outside the project is unchanged across opening/closing the menu and a 1440 -> 1600 -> 1440 resize.
- Final run after the last spec edit (a 400 ms wait so the menu picture is taken after its motion), `tests/ws-fit-label.spec.ts` alone, slot 1, released 18:39:25, log `v7/WS-3-logs/final.log`, output `v7/WS-3-final`: `12 passed (42.9s)`, 0 skipped. Pictures below are from this run.
- (b3)'s even split is 0.49 (the spec evens a saved quarter with 12 steps of 2%), so it reads 66%, not the Context table's 68% for 0.5.

## SHOTS (Decision 8; `v7/WS-3-final/ws-fit-label-SHOTS-{light,dark}-*/`, light and dark each)
Starting state: new project, Page view, one sentence; sidebar docked where it fits.
- `2560-rest` -- 2560 x 1415, one pane: "Does the zoom read 100%?" (yes, looked at in light).
- `1440-research-rest`, `1440-research-focus` (keyboard focus back on the trigger after Escape), `1440-research-menu-by-key` (menu opened with Enter, after its motion) -- "Does it say Fit and a number, and does the menu still tick 100%?" (looked at: "Fit 91%" whole with the focus ring; menu picture: trigger "Fit 91%", the menu ticks 100% in bold).
- `862x682-research-rest`, `862x682-research-zoom-control`, `850x600-research-rest`, `850x600-research-zoom-control` -- Research open, sidebar tucked: "Fit 68%" on the bar at 850 (looked at in dark).
- `{2560x1415,1440x900,862x682,850x600}-split-quarter-focus-{left,right}` -- two panes at 0.25 / 0.75, focus in each: "Does the number change with the pane you are in?" (looked at 2560 left: "Fit 66%").
Plain palette only; the card asks light and dark.

## Mac-only check
- On the Mac at 1440 x 900 with Research open: the zoom control reads "Fit 91%" whole, its menu ticks 100%; in a split, the number follows the pane with the caret; at 2560 with one pane it reads 100%. WEBKIT not on this card's line; not run.

## Document lines
- When the page is drawn smaller than the zoom, the zoom control reads Fit n% for the pane you are writing in.

## Status
CLAIMED (Chromium).
