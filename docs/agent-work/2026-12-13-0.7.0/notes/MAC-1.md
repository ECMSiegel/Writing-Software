# MAC-1 (T1058) -- the tests that fail on the new Mac, and the Undo notice that moves under the pointer
Worker w2c-opus-f (Opus), 2026-12-17. CLAIMED: headless Chromium; nothing here is the built Mac app.

## Progress
### Step 1 -- shared causes (machine settings, fonts, scroll bars, speed)
- System settings read (never changed): `AppleShowScrollBars` unset (Automatic), `AppleKeyboardUIMode` 0, `AppleInterfaceStyle` Dark, no `reduceMotion` key; display 2560 x 1440 at 200 Hz.
- Probe (`scratchpad/mac1/probe1.mjs`, headless Chromium 156 and WebKit 27.2 from Playwright): scroll bar width 0 (overlay scroll bars, so the always-visible scroll bars of a mouse-attached Mac are not what the headless browsers draw); `prefers-reduced-motion` false; `prefers-color-scheme` light (the system's Dark is not read); device pixel ratio 1; 13 px system-ui text 351.47 px, Futura 346.13 px. Ruled out as a shared cause: scroll bars, Reduce Motion, the dark system appearance.
- Probe (`probe2.mjs`): headless Chromium runs requestAnimationFrame at 60.9 a second (not the display's 200 Hz). After `page.setViewportSize`, the next `page.evaluate` runs **2 ms later** in page time; the page's ResizeObserver callback may or may not have run by then, and React's re-render from it has not. So a test that reads the app straight after an action now reads it before the app's next frame. On the Intel Mac a round trip took longer than that frame (inferred: no Intel timing exists to compare; GATE-2 passed these tests there).
- Shared cause found so far: **the test reads or acts before the app's next frame** (a test timing fault that the faster machine exposes). Shown per test below.

### Step 2 -- per test (in progress)
- ch-source-names:109: the test's own console lines show the stale panel: here "light 1280: panel 260 px wide" and "dark 900: panel 390 px wide" (the width of the window size before), on the Intel Mac (GATE-2 full.log) 260 / 390 / 390 every time. The names area is measured and scrolled before the workspace fit has narrowed or widened the Research panel for the new window; it then grows to 696 px and the picture's clip leaves the window (1049 > 1000).
- fp-export-popover:290 and ws-topbar-toggle:5: the Export popover puts focus on its first item one frame after opening (`src/export/ExportMenu.tsx`, the `requestAnimationFrame(() => focusByKey(items()[0]))` effect); its keys (Escape included) are handled on the popover. Both tests press Escape straight after the click, before that frame, so the Escape goes to the Export button and nothing closes it.
- motion:137: the test sets the Sort menu's inline `maxHeight` to 60 px straight after opening; the Popover's ResizeObserver (`grown` in `src/components/Popover.tsx`) schedules a measure for the next frame that writes `popup.style.maxHeight` back to the full cap, so the menu no longer scrolls (scrollTop 0).
- notice:238: probe (`scratchpad/mac1/specs/notice-probe.spec.ts`, log `MAC-1-logs/probe-notice2.log`): after the test scrolls the last cell to 14 px above the footer, 6 animations are still running and the scroller's range is 1420; after the click it is 1233 and scrollTop went 742 -> 601: Research's opening (the fit narrowing the page) was not over, and the cell ends at the footer's top edge (867.5 vs 868). The notice then scrolls 102 = 86 + 8 + 8 instead of 86 + 2. Not the 24 px move of part B.
- Probe `scratchpad/mac1/specs/combo-probe.spec.ts` (log `MAC-1-logs/probe-combo.log`):
  - A (Export, 4 openings): at the moment of the Escape `document.activeElement` is the Export button, no `.overflow-tip` exists, and the menu is still open after the Escape (4 of 4). Rival cause (a tip taking the first Escape, Decision 7) ruled out.
  - B (Sort menu): inline max-height 529px -> test sets 60px -> still 60px after frames 1 and 2 -> 529px at frame 3 (the Popover's `grown` ResizeObserver first callback schedules a measure that clears and rewrites `popup.style.maxHeight`). Proven.
  - C (w0-writer-shape fixture, 8 runs without and 8 with `editorCaughtUp` after the click): "bolded" was bold 16 of 16. Not reproduced.
  - D (part B): 1240 x 840, both motion settings: notice y 744 at rest (style bottom 40px), y 768 with More open; after `mouse.down` on Undo the menu is gone and the notice is at y 744; after `mouse.up` the section is not restored. 2560 x 1415: the formatting bar has no More (`hasMore false`).
  - E: one opening of Research at 850 x 600 showed one running animation in the aside ("research-aside is-fixed-head") and no JavaScript `cancel()` of it.

### Step 3 -- part B: why the notice moves
`src/components/Notice.tsx`, `place()`: "An open menu or popover keeps the notice in its corner" (RD-1, so a raised notice never sits over the Export popover's PDF row at 1280 x 480, tests/notice.spec.ts "notice never covers the Export popover PDF row"). With no open popover the notice is raised above the pane footer: `bottom = innerHeight - footerTop + 8` = 40 px; with one open it is cleared back to the stylesheet's `bottom: 16px`: the 24 px. The MutationObserver re-places it when a `.popover` node is added or removed: the Popover closes on document `pointerdown`, so under Reduce Motion the popover is removed during the press and the notice moves up before the release (the release and click land on the notice's text, not Undo); with motion the removal comes after the closing motion, so a quick click works and a press longer than the motion fails.
Fail-first (test "one click on Undo restores the section while a menu is open", 6 cases, before the fix; log `MAC-1-logs/failfirst-B.log`): 6 failed -- 2560 and 1240 light (motion): the quick click passed and the slow press failed ("slow press: one slow press on Undo restores the section", Expected 1, Received 0); 2560 and 1240 dark (Reduce Motion): the quick click failed ("click: one click on Undo restores the section", Expected 1, Received 0); 850 both: the test's own step that put the revealed sidebar away with Escape failed (focus not in the sidebar), corrected to the pointer-then-Escape way of tests/ws-topbar.spec.ts.
Fix (`src/components/Notice.tsx`, only): while a pointer pressed **on the notice** is down (window `pointerdown` in capture, before the Popover's own listener; narrowed after the advisor's review so presses elsewhere, divider drags and a swallowed `pointerup` are not affected) `place()` does nothing and remembers it was asked; on `pointerup`/`pointercancel` it runs on the next animation frame, which comes after the `click` of that release. The corner rule and every other placement are unchanged.
After the fix, the same test on the shared tree: 6 passed (inside `MAC-1-logs/notice-after.log`, 23 passed for the whole file). The fail-first was repeated on a clean `git archive HEAD` copy with only the new spec copied in (`scratchpad/mac1/head`, its Notice.tsx has no `pointercancel`; log `MAC-1-logs/failfirst-B2.log`): 6 failed, all at the Undo step. Raw lines:
```
  ✘  1 tests/notice.spec.ts:620:5 › one click on Undo restores the section while a menu is open (2560x1415, light) (6.2s)
  ✘  2 tests/notice.spec.ts:620:5 › one click on Undo restores the section while a menu is open (2560x1415, dark) (5.7s)
  ✘  3 tests/notice.spec.ts:620:5 › one click on Undo restores the section while a menu is open (1240x840, light) (6.1s)
  ✘  4 tests/notice.spec.ts:620:5 › one click on Undo restores the section while a menu is open (1240x840, dark) (5.6s)
  ✘  5 tests/notice.spec.ts:620:5 › one click on Undo restores the section while a menu is open (850x600, light) (7.1s)
  ✘  6 tests/notice.spec.ts:620:5 › one click on Undo restores the section while a menu is open (850x600, dark) (5.7s)
    Error: slow press: one slow press on Undo restores the section
    expect(locator).toHaveCount(expected) failed
    Expected: 1
    Received: 0
    Error: click: one click on Undo restores the section
    expect(locator).toHaveCount(expected) failed
    Expected: 1
    Received: 0
    Error: slow press: one slow press on Undo restores the section
    expect(locator).toHaveCount(expected) failed
    Expected: 1
    Received: 0
    Error: click: one click on Undo restores the section
    expect(locator).toHaveCount(expected) failed
    Expected: 1
    Received: 0
    Error: slow press: one slow press on Undo restores the section
    expect(locator).toHaveCount(expected) failed
```

### Step 4 -- the remaining intermittent tests
- ws-narrow-return:183 (AbortError): probe `scratchpad/mac1/specs/return-probe.spec.ts` (log `MAC-1-logs/probe-return-thr.log`, 6 runs of 850 light): in 4 of 6 the motions the helper awaited included two `CSSTransition`s on `.spy-line` (transform) in the panel's research rail that ended `idle` with "AbortError: The user aborted a request." (observed). Why they were cancelled is inferred: a CSS transition replaced by a newer value is cancelled, and its `finished` rejects. `Promise.all` then rejects. Seen as the very error of INT-1.
- w0-writer-shape:414: probes on the clean HEAD copy, the test's own fixture, 6 runs each: "bolded" is always bold; after the seven ArrowLefts the editor's caret was 37 (the end of "tail", not inside "bolded") in 4 of 6 (`head-copy.log`, BOLD) and 1 of 6 (`head-probe2.log`, TRAIL 3). Observed in that run: the editor's caret and the page's own caret are both at the end (offset 5) and no transaction comes in the next 1.5 s; in the passing runs a `handleDOMChange` transaction (ProseMirror reading the typed text from the page) arrives 3 to 5 ms after the keys. Inferred, not observed: the arrow keys were sent before ProseMirror had read the typed " tail", and were lost to that read. The fix is the repo's own order (`editorCaughtUp` before acting).
- rs-card-place:83: probe on the clean HEAD copy (`MAC-1-logs/head-copy.log`, "DRIFT"): the citation card's top goes 104 -> 112 px in the 196 ms after it shows (its entrance slide, two CSS transitions), then stays; the failure is exactly 8 px. A second probe on the original spec (`rs-corners.log`, 6 runs) logged at the first `corner()` two running CSS transitions and all three corners at 112: not reproduced there, so which read was 8 px off (new or preview) was not observed. Inferred: in a failing run a corner was read while the slide had not started or before its transitions existed. Failed 4 of 5 alone on the shared tree and 1 of 5 on the clean copy before the fix.
- ws-topbar:75 and :95: probe on the clean HEAD copy ("TOPBAR", 6 runs): right after the brought-back sidebar shows, the section name is 8 px wide and one frame later 56 px (the bar measures itself and turns Snapshot and Export into icons, WS-7). The test read in that first state (0 in INT-1). Whether that first state is ever painted is not proved (inferred: at most one frame).
- sc-window:343: not touched (w2c-opus-e, T1057). Sent it the 2 ms finding and the log paths (message #5670).

## What changed (files)
- `src/components/Notice.tsx` (part B; the only product change): placement waits while a pointer is pressed (see Step 3).
- `tests/notice.spec.ts`: new test "one click on Undo restores the section while a menu is open" (6 cases: 2560 x 1415, 1240 x 840, 850 x 600; light with motion, dark with Reduce Motion; each a quick click, a slow press and the keyboard, with pictures); notice:238 waits for Research's opening (`researchSettled`) and asserts the cell is 14 +-1 px above the footer before the notice.
- `tests/fp-export-popover.spec.ts`, `tests/ws-topbar-toggle.spec.ts`: wait for the Export menu's first item to have focus before Escape (the same assertion as fp-export-popover's own line 128).
- `tests/motion.spec.ts` (g): the 60 px cap given by a stylesheet rule the Popover reads as its cap, and a poll that the menu scrolls.
- `tests/ch-source-names.spec.ts`: two frames after each window size before measuring (the wait of `showTuckedSidebar`).
- `tests/ws-narrow-split.spec.ts` (`openResearch`), `tests/ws-narrow-return.spec.ts` (`openResearchByHeading`): poll until no motion runs in the panel (and, in narrow-split, two frames).
- `tests/w0-writer-shape.spec.ts`: `editorCaughtUp` before the arrow keys of `boldCaretFixture`.
- `tests/rs-card-place.spec.ts`: `corner()` polls for no running motion and the same top two frames running.
- `tests/ws-topbar.spec.ts`: `barSettled` (the bar's controls unchanged over two frames) after the sidebar is brought back, in (a) and (b).
No limit, tolerance or skip was changed; no sleep added (every wait is a poll of a state or a count of frames, as the repo's helpers do).

## Specs found (registered on T1058 before editing)
tests/fp-export-popover.spec.ts, tests/ws-topbar-toggle.spec.ts, tests/motion.spec.ts, tests/ch-source-names.spec.ts, tests/notice.spec.ts, tests/ws-narrow-split.spec.ts, tests/ws-narrow-return.spec.ts, tests/ws-topbar.spec.ts, tests/w0-writer-shape.spec.ts, tests/rs-card-place.spec.ts.

## The table
"5 alone" = `--repeat-each 5 --workers 1` on the shared tree (build of the tree at that moment, which holds other agents' uncommitted editor files: `MAC-1-logs/rerun5-src-status.txt`, `final-src-status.txt`). Logs: `five-alone.log` (first nine rows), `five-alone-2.log` (last three, after their fixes); the last three also 5 of 5 on the clean HEAD copy (`head-copy-fixed.log`, 25 passed).

| Test | Proved cause | What changed | 5 alone |
|---|---|---|---|
| ch-source-names:109 | Measured before the workspace fit resized the Research panel for the new window (its own log: panel 260 at 1280, 390 at 900) | two frames after each resize | 5/5 |
| fp-export-popover:290 | Escape pressed before the popover took focus (activeElement = Export button, no tip, 4 of 4) | wait for the first item's focus | 5/5 |
| motion:137 (g) | The Popover's next-frame measure rewrote the test's inline max-height (60px -> 529px at frame 3) | cap by stylesheet rule | 5/5 |
| notice:238 (4 variants) | Cell placed before Research's opening ended; page re-fitted, cell moved to the footer edge (scroll range 1420 -> 1233) | `researchSettled`, precondition asserted | 5/5 each (20) |
| ws-narrow-split:753 | Sideways scroll set while the pane had nothing to scroll (scrollWidth 112, 220 one call later; panel still animating) | `openResearch` waits for the panel's motion and two frames | 5/5 |
| ws-topbar-toggle:5 | Same as fp-export-popover:290 | same | 5/5 |
| sc-window:343 | not mine (T1057); finding sent to w2c-opus-e | none | not run |
| w0-writer-shape:414 | Arrow keys sent before the editor read the typed text; its read put the caret back at the end (4 of 6) | `editorCaughtUp` before the arrows | 5/5 (was 2/5 shared tree, 4/5 clean copy) |
| ws-narrow-return:183 (3 variants) | Awaited `finished` of rail `.spy-line` transitions that were cancelled (AbortError, 4 of 6) | poll for no running motion | 5/5 each (15) |
| ws-topbar:75 (both variants) | Name read in the frame before the bar turned its buttons into icons (8 px, then 56 px) | `barSettled` | 5/5 each (10) (was 4/5 handBack) |
| rs-card-place:83 | Corner read at the start of the card's 8 px entrance slide | `corner()` polls for a still card | 5/5 (was 1/5 shared tree) |
| ws-topbar:95 | Same as ws-topbar:75 (load only) | `barSettled` | 5/5 |

Shared cause of all eleven: on this Mac a test's next command reaches the page about 2 ms after the last one, before the app's next frame; the old Intel Mac's round trips were slower than a frame (inferred, no Intel timing). No font, scroll-bar or system-setting cause was found (Step 1). No app fault among them; part B is the one app fault, and it is older than this Mac (INT-1 found it).

## Checks (pasted last lines)
- `python3 docs/agent-work/2026-12-13-0.7.0/tools/plancheck.py --checks MAC-1` prints "unknown card MAC-1" (this task is not a plan card), so the checks are the launch message's list.
- TSC `npx tsc -b`: exit 0 (`MAC-1-logs/tsc.log` empty).
- Tests type check (the brief's command over the ten specs): exit 0, no error (`tsc-tests.log` empty; the two known base errors are in files not passed).
- `npm test -- src/fileSize.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/layoutPrimitives.test.ts`: "Test Files 5 passed (5) / Tests 38 passed (38)" (`unit-guards.log`). No budget file touched; no CSS changed.
- Every touched spec run whole, once, three workers (`whole.log`): "101 passed (1.6m)", 0 failed, 0 skipped -- ch-source-names 6, fp-export-popover 20, motion 7, notice 23, rs-card-place 5, w0-writer-shape 7, ws-narrow-return 4, ws-narrow-split 15, ws-topbar-toggle 1, ws-topbar 13. New test titles in it: "one click on Undo restores the section while a menu is open (2560x1415, light)" and the other five sizes/schemes.

## Pictures (part B; opened and judged)
`node_modules/.cache/personal-word-beta/v7/MAC-1-whole/notice-one-click-on-Undo-*/`: `mac1-undo-open-<menu>-<size>-<scheme>.png` (the menu open, the notice in its corner) and `mac1-undo-restored-<menu>-<size>-<scheme>.png` (after one click) for 2560 x 1415 (Export), 1240 x 840 and 850 x 600 (More formatting), light and dark. Question: "Is the menu open with the notice's Undo showing, and after one click is Temporary section back?" Opened 2560 light open (Export popover open, notice bottom right), 1240 light open (More open, notice in the corner over the footer's word count), 1240 dark restored (Temporary section back in the sidebar, no notice, no menu), 850 light open (More open, the notice over More's last rows), 850 dark restored (no menu, no notice; the sidebar is tucked at 850, so the restored row is shown by the test's count, not by this picture), 850 dark open from the first after-fix run (`MAC-1-notice/`). Answer: yes in each, except that the 850 restored picture cannot show the row.
Observation (not changed): while a menu is open the notice's corner place lies over the pane footer's right end ("0 words") at 1240 x 840 and over More's last rows at 850 x 600; that is the RD-1 corner rule, unchanged.

## Mac-only check
In the built app (WebKit, real mouse): at 850 x 600, delete a section, open More formatting, click Undo once with the mouse: the section comes back. Repeat with Reduce Motion on, and with the button held down for a second before releasing.

## Document lines
- Notice: while a pointer is held down, the Undo notice does not move; a move a menu's closing asked for happens after the release, so one click on Undo always lands.
- Tests on a fast machine: wait for the state the app reaches in its next frame (focus inside an opened menu, a panel's opening motion over, the editor caught up) before acting or measuring.

## After the advisor's review (final runs, Notice.tsx narrowed to presses on the notice)
- Every spec that reads the notice (34 files, found by a search of `tests/` for `.notice` and "Dismiss notification"), run whole once, three workers (`MAC-1-logs/notice-users.log`): "390 passed (3.8m)", "33 skipped", 0 failed. Skips per file equal BASELINE.md's: my-multiselect-projects 1, my-third-pane 4, ob-pins 3, readme-gallery 21, sidebar-context-menu 4. notice.spec.ts is among them (23 passed, so the new test passes with the narrowed hold).
- w0-writer-shape:414 alone 20 times (`w0-x20.log`): "20 passed (22.1s)".
- Part B test in WebKit (`PW_BROWSER=webkit`, output `MAC-1-wk`; `partB-webkit.log`): "6 passed (11.5s)". notice.spec.ts does not print the W0-W `browser: webkit` line, so the browser is known from the switch only. Still CLAIMED: WebKit is not the built app.
- TSC after the narrowing: exit 0.
