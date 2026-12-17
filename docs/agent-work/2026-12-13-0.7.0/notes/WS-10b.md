# WS-10b -- The floating sidebar never lies over the formatting bar's controls at 1600 x 900

Task: T1043 | Agent: `w2-opus-g` | Status: CLAIMED (Chromium only; not checked in the built Mac app).

## The cause, in plain English
When a project opens with "Floating sidebar and research" on, the app measures where the floating sidebar should start: just under the formatting bar. That first measurement happens a moment too early. The page sheet is already on screen, but the formatting bar is not: it is only drawn once the text editor inside the page exists (`src/editor/WriterShell.tsx`, `{editor && actionCtx && <FormatBar .../>}`). With no bar to measure, `documentEdges` (`src/components/floating.ts`) falls back to the sheet's top (y = 92), so the sidebar was placed 20 px too high.

The bar then appears (bottom y = 112) and pushes the sheet down. The fit did notice it, through the size watcher on `.writer-scroll`, but that watcher only re-measures on the *next* animation frame, followed by a React re-render. So at least one painted frame showed the sidebar 20 px too high every time a project opened in floating mode. The test sometimes caught that frame and sometimes did not. That is the "6 of 10".

### Measurements (headless Chromium, slot builds of the current tree)
- **Which group, how many pixels.** At 1600 x 900 the bar spans the whole width and its groups start at x = 193, inside the sidebar's x range (0 to 270). Only the vertical gap keeps them apart. In the wrong frame the sidebar box was {top 92, right 270} and the bar {top 72, bottom 112}. It overlapped group 0 (Undo/Redo) by 56 x 15.5 px and group 1 (zoom) by 21 x 15.5 px.
- **Every run, not just failing ones.** A per-frame recorder (`requestAnimationFrame` from page load) at 1600 x 900, 10 runs: `--float-top` was 60px (top 92) on the first painted frame in all 10. It became 80px (top 112) after 86, 174, 173, 139, 140, 182, 158, 140, 90 and 68 ms. The real WS-10 test, run 10 times alongside, failed 4 of 10. A pass or fail was only whether its single sample landed inside that window.
- **What the app read.** Wrapping `getBoundingClientRect` showed the first `documentEdges` call reading `.editor-paper` top 92 with no `.format-bar` in the page. `--float-top` was then written as 60px. The `.writer-scroll` observer fired about 50 ms later (height 796 to 756: the bar arrived). The re-measure read the bar's bottom as 112 one frame later, and 80px was written.
- **Settled state.** The final position was always correct (sidebar top = bar bottom = 112). At 500 ms and 2 s the samples never overlapped.
- **2560 x 1415 (the owner's size).** The same 20 px error happened on the first frame (1 wrong frame per run, 3 of 3). It overlapped no controls, because at 2560 the bar's groups sit far right of the sidebar. **1240 x 840:** the sidebar docks (no room), so it is not affected.
- **Would a writer see it?** Yes, as a jump, not as text over the buttons. The sidebar's box is transparent and its first text (the project title) starts about 36 px below the box top. So in the wrong frame the text sat just under the bar, then jumped down 20 px. The box itself, which takes clicks, did lie over Undo/Redo and the zoom menu during that window. It lasted 68 to 182 ms in headless Chromium under test load. How long it lasts in the Mac app is unknown (at least one frame).

## What changed
- `src/components/floating.ts` (`useMarginFit`): a `MutationObserver` on the `.writer` element's direct children only (the format bar and Find bar mount there). When one is added or removed, it re-measures at once and commits with `flushSync`, before the browser paints, so the first frame with the bar also has the sidebar under it. It is disconnected with the rest on cleanup. 7 lines. `.writer`'s direct children (`src/editor/WriterShell.tsx`) are FormatBar, FindBar, `.writer-scroll` and TableContextMenu. All of them mount when the editor is created or on an explicit action (Find, a table right-click), so typing, selection, hover and scroll never fire the observer; the note peek and ruler live inside `.editor-viewport`, not here. The callback runs as a microtask after React's commit has returned, so `flushSync` is not called from inside a lifecycle (the production build hides React's warning, so the E2E cannot vouch for that).
- `tests/ws-10b-first-frame.spec.ts` (new, the coordinator's request): the "slow frames" guard as a lasting test, at 2560 x 1415 then 1600 x 900. It holds every animation-frame callback back 1.5 s, so a correction that waits for a frame is still off when the test looks.
- Not taken: predicting the bar's height when no bar is present. With the toolbar hidden (`showToolbar` false, `src/editor/FormatBar.tsx`) there is never a `.format-bar`, and the sheet's top is the right answer there. Also not taken: no fit until the bar exists, because that would draw the docked panel for a frame and shift the page sideways.
- `tests/floating.spec.ts` (held by T1004) is untouched.

## Fail-first
Temporary spec `tests/ws10b-measure.spec.ts`, moved out of tests/ and kept at `node_modules/.cache/personal-word-beta/v7/WS-10b-logs/ws10b-measure.spec.ts`. It has two kinds of case:
- **"every frame".** It records each painted frame from page load and fails if any frame drew the floating sidebar above the bar's bottom. It runs at 1600, 2560 and 1240.
- **"slow frames".** It holds every `requestAnimationFrame` callback back 1.5 s, so the stale state stays on screen. It takes the same overlap assertion as WS-10 (c) plus "sidebar top = bar bottom", and a picture. It runs at 1600 and 2560.

Untouched tree (fresh build), `--repeat-each 3`:
```text
WS10B 1600 floatingFrames=2 wrongFrames=1   (x3)
WS10B 2560 floatingFrames=2 wrongFrames=1   (x3)
WS10B 1240 floatingFrames=0 wrongFrames=0   (x3)
WS10S 1600 {"sidebar":{"l":0,"t":92,"r":270,"b":900},"bar":{"l":0,"t":72,"r":1600,"b":112},"hits":[{"i":0,"dx":56,"dy":15.5},{"i":1,"dx":21,"dy":15.5}]}
WS10S 2560 {"sidebar":{"l":0,"t":92,"r":270,"b":1415},"bar":{"l":0,"t":72,"r":2560,"b":112},"hits":[]}
    Error: sidebar does not overlap format bar controls
    Error: sidebar starts at the bar's bottom
    Error: no frame drew the floating sidebar above the bar's bottom
  12 failed
  3 passed (18.9s)
test-slot: 07:47:54 slot 2 released (WS-10b-ff) status=1
```
With the fix (fresh build), same spec:
```text
WS10B 1600 floatingFrames=1 wrongFrames=0   (x3)
WS10B 2560 floatingFrames=1 wrongFrames=0   (x3)
WS10S 1600 {"sidebar":{"l":0,"t":112,"r":270,"b":900},"bar":{"l":0,"t":72,"r":1600,"b":112},"hits":[]}
WS10S 2560 {"sidebar":{"l":0,"t":112,"r":270,"b":1415},"bar":{"l":0,"t":72,"r":2560,"b":112},"hits":[]}
  15 passed (14.7s)
```
"slow frames" passing shows the fix does not depend on frame timing. Logs: `node_modules/.cache/personal-word-beta/v7/WS-10b-logs/` (`measure2.log` is the 10-run record and the real test's 4 of 10, `failfirst.log`, `fix.log`, `card.log`).

### The lasting guard, tests/ws-10b-first-frame.spec.ts
Fail-first: `src/components/floating.ts` put back to its committed text (announced, #5542), built in slot 2, the fix copied back straight after the build inside the same slot command, `cmp` clean (announced, #5545). Then the guard was run against that build:
```text
    Error: sidebar top (92) vs bar bottom (112)
    Received:    20
    Error: sidebar does not overlap format bar controls
    + Received  + 14
  2 failed
test-slot: 08:08:55 slot 2 released (WS-10b-guard-ff) status=1
```
With the fix, fresh build, `--repeat-each 10`:
```text
  20 passed (18.1s)
test-slot: 08:09:41 slot 2 released (WS-10b-guard) status=0
```
Test type-check (the WORKER-BRIEF command on `tests/ws-10b-first-frame.spec.ts`): no errors.

## Check outputs
### The target: WS-10 (a)-(d) at 1600 x 900, 20 times, fresh build
`PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/floating.spec.ts -g "WS-10 \(a\)-\(d\).*1600" --repeat-each 20` (same slot run as `fix.log`):
```text
  20 passed (27.4s)
test-slot: 07:49:40 slot 2 released (WS-10b-fix) status=0
```
(Before the fix, same command at `--repeat-each 10`: `4 failed / 6 passed`.)

### WS-10 card, 3. E2E (exact CHECKS.md command)
`scripts/test-slot.sh "WS-10" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/floating.spec.ts tests/ws-work-column.spec.ts tests/fp-note-peek.spec.ts --trace off --output node_modules/.cache/personal-word-beta/v7/WS-10'`
```text
  71 passed (3.3m)
test-slot: 07:53:32 slot 2 released (WS-10) status=0
```
71 = floating.spec.ts 46 (BASELINE 42 + WS-10's 4) + ws-work-column.spec.ts 16 + fp-note-peek.spec.ts 9 (BASELINE 9). 0 skipped. The build (12:49:55 to 12:53:32 UTC) finished before w2-opus-h's announced fail-first window (#5540, 12:53:55 UTC).

### Other specs that turn floating mode on (useMarginFit serves them all)
`scripts/test-slot.sh "WS-10b-wide" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/alignment.spec.ts tests/ap-citation-card.spec.ts tests/fp-headings.spec.ts tests/fragments-panel.spec.ts tests/hs4-sidebar-align.spec.ts tests/lk-disabled.spec.ts tests/my-find-project.spec.ts tests/my-research.spec.ts tests/of2-fragment-title.spec.ts tests/of3-rulers.spec.ts tests/rs-card-focus.spec.ts tests/rs-card-look.spec.ts tests/rs-card-pending.spec.ts tests/rs-card-place.spec.ts tests/sb-bottom-rules.spec.ts tests/sb-panel-heading.spec.ts tests/scroll-fade.spec.ts tests/sidebar-context-menu.spec.ts tests/sidebar-search.spec.ts tests/w07-scenes.spec.ts tests/w9-side-ruler.spec.ts --reporter line --trace off --output node_modules/.cache/personal-word-beta/v7/WS-10b-wide'`
```text
  17 skipped
  149 passed (3.5m)
test-slot: 08:03:10 slot 1 released (WS-10b-wide) status=0
```
0 failed. The 17 skipped are inferred to be `tests/w07-scenes.spec.ts`'s before-pictures, which are gated on `W07_BASELINE` (`test.skip(!process.env.W07_BASELINE, ...)`); they were not counted one by one. `tests/layout-invariants.spec.ts` (held by T1004) was not run. The build started at 12:58:57 UTC, after w2-opus-h's announced 2-minute window (12:53:55); no "restored" message was seen.

### WS-10 card, 1. BUDGET
`npm test -- src/layoutPrimitives.test.ts src/components/floating.test.ts`: `Test Files 2 passed (2)`, `Tests 15 passed (15)`. No CSS changed, so no number moved. `npm test -- src/fileSize.test.ts`: `Tests 2 passed (2)` (floating.ts is not in the budget, 217 lines).

### TSC
`npx tsc -b`: no errors (exit 0).

### WS-10 card, 2. SHOTS
The card run re-took WS-10's pictures with the fix: `node_modules/.cache/personal-word-beta/v7/WS-10/floating-WS-10-floating-mo-190ec-00-and-1240-light-and-dark-/ws10-floating-{2560x1415,1600x900,1240x840}-{light,dark}.png`. The 2560 x 1415 light picture and then the 1600 x 900 light one were looked at. The settled state is unchanged: the sidebar title sits under the bar, the bar groups are centred over the page, and nothing overlaps.
Pictures of the first frame with frames held back (the "slow frames" case):
- 2560 x 1415: `v7/WS-10b-ff/ws10b-measure-WS-10b-slow--a8757-is-already-clear-of-the-bar/ws10b-slow-2560.png` (before) and the same name under `v7/WS-10b-fix/` (after).
- 1600 x 900: `ws10b-slow-1600.png` under `v7/WS-10b-ff/` and `v7/WS-10b-fix/`, plus crops of the top-left 560 x 230 in `v7/WS-10b-logs/before-crop.png` and `after-crop.png`. Before: the sidebar title sits 20 px higher than its settled place. After: in its settled place from the first frame.

## Mac-only check
In the built Mac app at 2560 x 1440, then at 1600 x 900, with Settings > General "Floating sidebar and research" on: open a project from the Projects page and watch the sidebar's title. It should appear in its final place, under the formatting bar, with no 20 px downward jump. Repeat with the toolbar hidden: the sidebar should start level with the page sheet, as before.

## Document lines
- Floating mode: the sidebar is placed under the formatting bar from the first frame a project opens; it no longer appears 20 px higher and jumps down.

## For the coordinator
- The WS-10 test can only catch this fault by chance (it samples once). The guard that cannot pass by luck is now `tests/ws-10b-first-frame.spec.ts`, as asked.
