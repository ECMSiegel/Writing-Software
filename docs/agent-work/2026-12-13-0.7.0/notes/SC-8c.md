# SC-8c -- Scrolling no longer redraws the whole app for the sidebar's progress (T1051)

Worker: w2-opus-p (Opus). Status: CLAIMED, not VERIFIED. Not run in the Mac app.
SC-8c is not in PLAN.md (`plancheck.py --checks SC-8c` says "unknown card SC-8c"), so the checks are the ones in the launch message.

## What changed
- `src/components/scrollspy.ts`
  - `useWriteProgress` no longer keeps the progress in React state. Before, every 0.001 of scroll progress set state in App, so App recounted words and redrew the sidebar, the toolbar and every live section about every frame while scrolling.
  - Each measure (one per frame at most, as before) now writes `--spy-progress` straight onto the filled sidebar line. This is the same property, with the same three decimals, that SpyRail draws from its prop.
  - The hook still returns the latest value at render, so a line that React draws anew (another section opened, a pane focused) starts at the right value.
  - A MutationObserver on `.sidebar` (only `data-state` and `data-progress` attributes, plus added or removed nodes) asks for a measure when the sidebar alone draws a rail again, for example Manuscript hidden and shown.
  - `.sidebar` is always rendered; the tucked and floating states only change classes on its shell.
- `src/app/useSidebarSpy.ts`: in the end, unchanged.
  - A first version added a layout effect there, and a guard in the hook, for the moment writing stops (Read, Comments, Bibliography).
  - I took both out as not needed. Entering Read, the first render has no read-active line, so React clears `--spy-progress` and then sets it fresh. Comments and Bibliography light no line.
  - Spec case (a) now goes to Read and back after a scroll with no App render, and checks the fill.
- Not changed: App.tsx, ProjectSidebar.tsx, SpyRail.tsx, scrollspy.css, `useReadSpy` (Read keeps its own state, as before), section marking, Find, jumps, keyboard focus in the sidebar, typing, saving, the scrolling view's live window.

## Why the direct write and not 1% steps
The before-count settled it. In the one-section writer at 2560 x 1415, a 40 px step moves the progress about 0.005, so 1% steps would have cut the redraws only by about half. In a long manuscript in the scrolling view a step is about 0.001, so 1% steps cut them by about ten. Either way the redraw count would still grow with the scroll and depend on the size of the document. A 1% step is also visible on a short section, and the card says to choose the other way in that case. The direct write draws exactly the values drawn today (three decimals, every frame), with no App redraw at all.

## What the writer sees (before and after)
- Same look and motion. The new spec checks, frame by frame over 100 steps, that the drawn fill (1 - the remainder's scaleX) equals scrollTop / (scrollHeight - clientHeight) within 0.0015:
  - in the one-section writer, Page view, 2560 x 1415: 0.005 to 0.469 both before and after;
  - in the scrolling view: 0.001 to 0.106 both before and after;
  - in split panes (focused pane, the unfocused pane leaves the fill alone, focus moves).
- Before the fix, the per-frame fill checks of (a) and (b) passed, because in those two cases they come before the count. So "looks the same" is measured against today's values there, not assumed. In (c) the count comes first, so the split-pane fill was not checked on the base code. It is checked only after the fix.
- The scrolling view's fill still shows progress through the whole manuscript, not the section. That is today's behaviour; the trace notes leave it as an owner question.

## Spec: tests/sc-progress-redraw.spec.ts (new)
- **How it counts redraws.** A `__REACT_DEVTOOLS_GLOBAL_HOOK__` installed before load counts the commits in which App itself rendered (PerformedWork flag on the first component under the root). The counter is shown to work: opening Settings raises it.
- **The cases:**
  - (a) one-section writer, 100 steps of 40 px: App renders at most MAX_RENDERS (10), the fill follows every step. Then:
    - an unrelated App render (Settings) keeps the fill right;
    - after a short move with no App render, Manuscript hidden and shown (the sidebar's own state) draws the new line at today's position;
    - Read and back: the fill shows the editor's place again.
  - (b) scrolling view (4 long sections), 100 steps of 40 px inside Section 1: at most 10 App renders, and the fill follows.
  - (c) split panes: at most 10 App renders while scrolling the focused pane. The fill follows the focused pane only, and switches when focus moves left.
- **The 4 App renders left after the fix** are the page counter ("page n of 9", App state at hook index 82), one per page scrolled past. This was found with a scratch probe that listed which App hooks changed per commit. They are not this card's.

### Fail-first (base code, Chromium, log `node_modules/.cache/personal-word-beta/v7/SC-8c-logs/failfirst.log`)
```
SC-8c writer: App renders over 4,000 px = 104; fill 0.005 -> 0.469
  ✘  1 tests/sc-progress-redraw.spec.ts:99:1 › (a) one-section writer: scrolling 4,000 px moves the fill without redrawing App (5.3s)
SC-8c scrolling view: App renders over 4,000 px = 104; fill 0.001 -> 0.106
  ✘  2 tests/sc-progress-redraw.spec.ts:136:1 › (b) scrolling view: scrolling 4,000 px inside one section does not redraw App (6.9s)
  ✘  3 tests/sc-progress-redraw.spec.ts:156:1 › (c) split panes: the fill follows the focused pane only (4.2s)
    Error: App renders while scrolling 4,000 px in one section  Expected: <= 2  Received: 104
    Error: App renders while scrolling 4,000 px inside Section 1  Expected: <= 2  Received: 104
    Error: App renders while scrolling the focused pane  Expected: <= 2  Received: 62
  3 failed
```
(The ceiling was 2 then. It is 10 now, after the 4 page-counter renders were found; 104 and 62 still fail it.)

### Doctored check: the MutationObserver
This was run on a scratch build: the probe copy of the source with this card's two files, and `mo` set to null. Nothing in the shared tree was touched. Case (a) fails at the hidden-and-shown rail: `after the rail is drawn again  Expected: <= 0.0015  Received: 0.014547...`. The same spec passes on the build with the observer. Logs: `/private/tmp/claude-502/s/429110363833/scratchpad/sc8trace/results8c/spec2-Snomo.log`, `spec2-S.log`.

## Measurements (the trace's method)
- **Method.** `sc8trace/tests/zz-sc8trace.spec.ts`, unchanged; Chromium headless, production build with `VITE_SC_TRIAL=1`, 2560 x 1415, Page view, 1,500 words per section (3-character words), port 1477, through `scripts/test-slot.sh`.
- **Builds.** A0 = the trace's probe source (render counters). S = the same with this card's `scrollspy.ts` and `useSidebarSpy.ts` as they stood at 16:40, which still had the layout effect and guard later removed. The scroll path is the same: the effect ran only when not writing, and the guard was one boolean read per frame.
- **Runs.** Alternated A0 / S, 3 rounds at 60 and at 200 sections. Script: `sc8trace/series8c.sh`; rows: `sc8trace/results8c/results.jsonl`.
- **Load.** The 1-minute load was 6 to 38 (other agents' runs), logged per run below.
- **Sections in the tables.**
  - "Control" is the scroll to Section 13 with the live set held, so no mounts.
  - "Scroll" is the scroll from Section 13 to Section 37 (24 mounts).
  - "App renders" are the trace's own counter.

| Run | Load (start -> end) | Control: busy % / longest ms / dropped % / App renders | Scroll: mount median / p95 ms, longest task ms, tasks > 33 ms, busy %, dropped %, App renders |
|---|---|---|---|
| A0 60 r1 | 8.2 -> 7.9 | 47 / 13.9 / 0 / 202 | 25.7 / 31.6, 34.5, 3, 55, 0.1, 468 |
| S 60 r1 | 31.6 -> 28.0 | 17 / 22.6 / 6.9 / 2 | 23.9 / 29.7, 34.9, 2, 25, 1.7, 0 |
| A0 60 r2 | 18.5 -> 38.1 | 95 / 181.1 / 38 / 372 | 43.2 / 107.1, 156.5, 124, 92, 33.6, 719 |
| S 60 r2 | 29.7 -> 23.3 | 17 / 15.5 / 0 / 2 | 23.6 / 31.7, 126, 8, 27, 2.2, 0 |
| A0 60 r3 | 14.9 -> 10.5 | 49 / 15.8 / 0 / 202 | 26.5 / 30.9, 34.7, 3, 57, 0.4, 482 |
| S 60 r3 | 8.0 -> 6.5 | 18 / 13.7 / 0 / 2 | 22.1 / 25.9, 32.8, 0, 24, 0, 0 |
| A0 200 r1 | 7.5 -> 26.3 | 98 / 212 / 35.9 / 261 | 79.6 / 223.8, 650.9, 312, 96, 60.7, 441 |
| S 200 r1 | 26.3 -> 19.2 | 26 / 180.7 / 3.2 / 2 | 37.5 / 43.4, 49.8, 24, 32, 4, 0 |
| A0 200 r2 | 35.1 -> 28.7 | 99 / 202.3 / 47.3 / 261 | 62.3 / 162, 331.1, 177, 94, 39.4, 441 |
| S 200 r2 | 21.0 -> 15.8 | 23 / 43.9 / 0.5 / 2 | 32.8 / 46.8, 56, 24, 30, 3.5, 0 |
| A0 200 r3 | 10.0 -> 7.8 | 94 / 57.8 / 1 / 261 | 49.6 / 63.1, 134.2, 57, 90, 16.9, 441 |
| S 200 r3 | 6.2 -> 5.4 | 28 / 25.5 / 0 / 2 | 35.3 / 40.2, 56.2, 24, 30, 3.4, 0 |

Medians of the 3 runs (agg.py):
- **60 sections.**
  - Control busy: 49% -> 17%.
  - Scroll: busy 57% -> 25%; mount 26.5 -> 23.6 ms; tasks over 33 ms 3 -> 2; App renders about 480 -> 0.
- **200 sections.**
  - Control busy: 98% -> 26%; dropped frames 35.9% -> 0.5%.
  - Scroll: busy 94% -> 30%; mount 62.3 -> 35.3 ms; dropped frames 39.4% -> 3.5%; App renders 441 -> 0.
- The S rows ran at the same or higher load than A0 in rounds 1 and 2 and are still better. Round 3 (both quiet, load 6 to 10) gives the cleanest pair:
  - 60 sections: 57% -> 24% busy, mount 26.5 -> 22.1 ms.
  - 200 sections: 90% -> 30% busy, mount 49.6 -> 35.3 ms.
- Opening numbers are not touched by this card and are noisy here; not compared.
- Still open at 200 sections: 24 tasks over 33 ms per 24 mounts (one per mount, about 50 to 56 ms longest). That is the per-mount cost (trace part 2C), not this card.

## Specs found
None edited. Run as checks: tests/scrollspy.spec.ts, tests/sidebar-selection.spec.ts, tests/sc-window.spec.ts, tests/sc-bodies.spec.ts, tests/sc-off.spec.ts, and Read/rail specs tests/sb-rail-destination.spec.ts, tests/kb-rails.spec.ts, tests/rd-read-paper.spec.ts (the Read progress cases are scrollspy (l) and (l2)).

## Checks
Logs are in `node_modules/.cache/personal-word-beta/v7/SC-8c-logs/`.

### Final code (the layout effect and guard removed; spec with the Read hop): these are the runs that count
**Chromium** (`final-chromium.log`, built 17:37; browser-identity, sc-progress-redraw, scrollspy, sidebar-selection, sc-window, sc-bodies, sc-off, sb-rail-destination):
```
browser: chromium
  ✓   12 tests/sc-progress-redraw.spec.ts:103:1 › (a) one-section writer: scrolling 4,000 px moves the fill without redrawing App (29.8s)
  ✓   19 tests/sc-progress-redraw.spec.ts:165:1 › (b) scrolling view: scrolling 4,000 px inside one section does not redraw App (35.2s)
  ✓   24 tests/sc-progress-redraw.spec.ts:185:1 › (c) split panes: the fill follows the focused pane only (8.6s)
  ✘   72 tests/sc-window.spec.ts:343:3 › short sections never seen: ... (continuous 50%) (18.3s)   [Received 276, expected <= 2]
  -   93 tests/sc-window.spec.ts:460:1 › opening: ... (skipped unless a trial build)
  1 failed
  1 skipped
  134 passed (15.2m)
```
- The one failure is an SC-8b case: its log line reads "SC-8b 50%".
- `tests/sc-window.spec.ts` was edited at 17:39, during this run, by T1049, which is still in progress.
- Re-run alone on the same code (`scwindow-rerun.log`, built 18:00):
```
SC-8b 100%: Section 100's top moved 0.0 px while the sections around it mounted
  ✓  1 tests/sc-window.spec.ts:343:3 › short sections never seen: ... (continuous 100%) (15.5s)
SC-8b 50%: Section 100's top moved 0.0 px while the sections around it mounted
  ✓  2 tests/sc-window.spec.ts:343:3 › short sections never seen: ... (continuous 50%) (9.6s)
  2 passed (30.4s)
```
- **WebKit** (`final-webkit.log`): browser-identity, sc-progress-redraw, scrollspy.
  - Result: `browser: webkit`, `40 failed`, `28 passed (22.3m)`.
  - All 3 sc-progress-redraw cases and every scrollspy case except "RD-7 shots" passed, including (k), (l) and (l2).
  - The 40 failures are all "RD-7 shots: Read's rail at ...". They fail the same way on the base build (below).

### Earlier runs (history; code at that time noted)

**Chromium, code with the layout effect, spec before the Read hop** (`chromium2.log`; E2E of browser-identity, sc-progress-redraw, scrollspy and sc-window):
```
browser: chromium
SC-8c writer: App renders over 4,000 px = 4; fill 0.005 -> 0.469
SC-8c scrolling view: App renders over 4,000 px = 4; fill 0.001 -> 0.106
  ✓   1 tests/sc-progress-redraw.spec.ts:103:1 › (a) one-section writer ... (20.7s)
  ✓   6 tests/sc-progress-redraw.spec.ts:151:1 › (b) scrolling view ... (20.3s)
  ✓   9 tests/sc-progress-redraw.spec.ts:171:1 › (c) split panes ... (10.4s)
  ✘  43 tests/sc-window.spec.ts:426:1 › probe: ControlOrMeta+ArrowUp, mode off and on (4.0m)
  -  81 tests/sc-window.spec.ts:449:1 › opening: the sections in view are ready first, ... (skipped)
  1 failed
  1 skipped
  86 passed (14.0m)
```
- Every scrollspy case passed, including (k) Write progress and (l) and (l2) Read progress.
- The one failure is SC-8b's new probe (see "For the coordinator"); w2-opus-n has been told (msg #5614). In the final run the probe passed.
- The skipped "opening" case skips unless the build is a trial build; it is the same in both runs.

**Chromium, the wider set** (`chromium.log`, built 16:44: code with the layout effect; spec at ceiling 10, before the hidden-and-shown and Read-hop changes): sc-progress-redraw, sidebar-selection, sc-window, sc-bodies, sc-off, sb-rail-destination, kb-rails, rd-read-paper.
```
  2 failed
  1 skipped
  85 passed (9.0m)
```
- The 2 failures are both sc-window: the SC-8b probe above, and "dense: 300 one-line sections", which SC-8b was rewriting during the run.
- sidebar-selection, sc-bodies, sc-off, sb-rail-destination, kb-rails and rd-read-paper all passed.

**Chromium, first run after the fix** (`after1.log`; sc-progress-redraw and scrollspy): 65 passed, 2 failed. The 2 were (a) and (b) at the old ceiling of 2, with 4 renders each from the page counter. All 51 scrollspy cases passed.

**WebKit** (`webkit2.log`, code with the layout effect, spec before the Read hop):
```
browser: webkit
SC-8c writer: App renders over 4,000 px = 4; fill 0.005 -> 0.469
SC-8c scrolling view: App renders over 4,000 px = 4; fill 0.001 -> 0.106
  4 passed (19.6s)
```
**WebKit, scrollspy** (`webkit.log`): 27 passed, 40 failed.
- All 40 failures are "RD-7 shots: Read's rail at ..." failing `toBeFocused` after Tab (the WebKit Tab-to-button behaviour BASELINE.md notes under WebKit).
- The same case fails the same way on the base build: scratch `out-A0`, log `sc8trace/results8c/wk-base.log`, `Received: inactive`, 1 failed. So it is not this card.
- Every progress case, (k), (l) and (l2), passed in WebKit.

**Not in a browser:**
- TSC: `npx tsc -b`, exit 0. An earlier run showed TS2339 in `src/tableRepair.test.ts`, which belongs to T1050 / w2-opus-q while in progress; it was clean on re-run.
- Unit tests, GUARDS, BUDGET and RATCHET: `npm test -- src/components/scrollspy.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/layoutPrimitives.test.ts src/fileSize.test.ts`, giving `Test Files 6 passed (6)`, `Tests 65 passed (65)`.
- Spec TSC (the brief's command on `tests/sc-progress-redraw.spec.ts`): exit 0, no output.
- `git diff --check` on the two source files: clean.

## Mac-only check
- Hand test in the built app:
  1. Open a long section and scroll slowly with the trackpad. The active sidebar line's dark part grows smoothly with the scroll, as before.
  2. Hide and show Manuscript with its chevron. The line comes back at the same fill.
  3. Open Read: the line follows the section being read.
  4. Back in the writer, the line shows the editor's place again.
- In a 200-section project in the scrolling view, scrolling should feel smoother than in 0.7.0 wave 1.

## Document lines
None: nothing a writer sees changed.

## For the coordinator
- `useReadSpy` (Read mode) still sets App state every 0.001 of section progress, so scrolling in Read still redraws App. It is the same pattern, not this card (the card names useWriteProgress). Possible follow-up card: give `useReadSpy` the same direct write, keeping the active id in state.
- The sc-window failures are attributed to SC-8b, not yet confirmed by its owner (w2-opus-n has not replied to msg #5614). Every failing sc-window case is an SC-8b case: the probe, "dense", and "short sections never seen", which passed alone at 0.0 px on the final code. The first Chromium run's failures belong to SC-8b (T1049, w2-opus-n, in progress). The spec and `useSectionWindow.ts` were edited at 16:49 and 16:50, during this run:
  - "probe: ControlOrMeta+ArrowUp" is a new SC-8b probe and is not in `notes/approved/SC-8b-base`;
  - "dense: 300 one-line sections" was rewritten for the owner's "live past 24" answer.
  Neither touches the sidebar progress.
