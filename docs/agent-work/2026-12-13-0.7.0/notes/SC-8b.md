# SC-8b (T1049) -- No minimum section height in the scrolling view
Agent `w2-opus-n` (Opus 5.5). CLAIMED, never VERIFIED (Chromium preview, plus one WebKit run of sc-window; not the Mac app). Logs: `node_modules/.cache/personal-word-beta/v7/SC-8b-logs/`. Base copies: `notes/approved/SC-8b-base/` (`tools/approved_copy.py T1049 SC-8b-base`; WriterShell.tsx copied by hand when it was added).

**State:** stopped at 21:4x on the cap question (Q082); the owner answered "Yes, keep them live" (every section on screen is live, even past 24; 24 stays the limit for everything else). Built below under "The owner's rule"; then sent to review. The sections "The stop" and its options are kept as the record of the question.

## What a writer now sees
- "Scroll through sections", continuous view: a one-line or empty section is followed by the ordinary quiet gap (Section 2's line to Section 3's line: 64 px at 100%, was 648 px), not by about half a screen of empty paper.
- Page view: unchanged, each section on its own sheet.
- Mode off, Read, Bibliography: unchanged (the single editor's writing area still has its 43vh minimum; the rule is scoped to `.section-scroll`).
- A click on the blank gap between two sections, or on the blank below the last section, now puts the caret at the end of the section above (before: nothing happened; the gap between slots was already dead before this card, the blank below the last is new now that short manuscripts no longer fill the window).

## What changed
- `src/editor/editor.css`: `.section-scroll .writing-surface { min-height: 0; }` beside the Page view rule (zero value: no budget count; not an override of a primitive). `.section-scroll` exists only in the mode (SectionSlots) and in the trials (`src/editor/sectionTrial.tsx`), so the trials lose the minimum too.
- `src/editor/useSectionWindow.ts`: the continuous estimate drops the `max(43vh, ...)` floor and takes the line height from the paper's own `--document-size` (pt) x `--document-line` (was a fixed 28 px; the default look draws 24 px, so the old floor hid a 4 px per line error), plus one font size per paragraph when the paragraph look adds space after, plus the 32 px foot, times the zoom. New input `paperStyle`.
- `src/editor/SectionSlots.tsx`: passes `paperStyle` to the window.
- `src/editor/WriterShell.tsx` (added to the task with `files add`): `bodyUnder` takes the event and the scroller; a press outside every slot goes to the last slot whose top is above the pointer (else the first); in the mode only, `.writer-scroll` gets a mousedown for presses on itself (the blank below the last section), which runs the same `blankPageClick`. `blankClick.ts` not touched. Off the mode the scroller has no handler and the viewport's handler is as before.
- `tests/sc-window.spec.ts`: new cases (below); the dense case runs at three sizes and saves a picture; the 43vh comment in it updated.
- `src/styles.css`: not changed (the base rule stays for the single editor).
- Line counts (final): useSectionWindow.ts 279, sectionWindow.ts 105, SectionSlots.tsx 148, WriterShell.tsx 593 (budget 633). No budget number touched. `src/editor/sectionWindow.ts` and its test were added to the task for the owner's rule (below).

## New cases (sc-window)
1. "short sections: the ordinary gap after a one-line or empty section in continuous view, a full sheet each in Page view"
2. "short sections never seen: the place-holder is the drawn height and the top block stays within 2 px (continuous 100%)" and "(continuous 50%)"
3. "short sections: a click beside, below, between and after them puts the caret where a writer expects; the empty one shows its placeholder"
4. "pictures: three short sections in a row, both views, two sizes, light and dark"
5. "mode off: the single editor's writing area keeps its 43vh minimum"
6. "dense: ... continuous, 2560 x 1415 at 50%" and "... at 100%" (SC-8's tall-window case keeps its title).

## Fail-first (`failfirst.log`, base tree, trial build)
- Case 1: `Error: the gap after Section 2 / Expected: <= 80 / Received: 648.4375`.
- Case 3: `Error: beside Section 3's line ... Expected: focused / Received: inactive` (Section 3 was below the window).
- Case 2 passed on the base tree (estimate and drawn both 640.4 px: the floor made them agree), so its fail-first is the first run after the CSS change, before the estimate fix (`r1.log`): `Section 100 ("Line 100.") estimated 60.0 px, drawn 56.0 px` / `Expected: <= 1 / Received: 4` (100%) and `Received: 2` (50%).
- Case 3 after the CSS change, before the click fix (`r1.log`): `Error: between Section 2 and Section 3 ... Received: inactive`; after the gap fix (`r2.log`): `Error: below the last section ... Received: inactive`; after the scroller fix (`r3.log`): passes.
- Base tree dense counts (`failfirst.log`): 5 sections in view in the tall window, 4-5 at 2560 x 1415 at 50%, 2-3 at 100%.

## The stop: more than 24 sections can be in view
Measured (Chromium, `r3.log`; 300 one-line sections with every seventh empty, default look 12 pt, 1.5 spacing, caret far away in Section 1):

| Window | Zoom | View height | Sections in view | Live of those |
|---|---|---|---|---|
| 1240 x 2400 (SC-8's tall window) | 50% | 2256 px | **38** | 23 |
| 2560 x 1415 (owner's size) | 50% | 1271 px | 22 | 22 |
| 2560 x 1415 | 100% | 1271 px | 15 | 15 |

- A one-line section at 50% is 28 px plus the 32 px gap between sections (the gap does not shrink with zoom): about 60 px each. With the caret's section kept live far away, 23 slots are left for the view.
- What a writer sees when it overflows (picture `v7/SC-8b/sc-window-dense-300-one-li-69991-iew-is-live-edges-clickable/dense-1240x2400-50.png`, looked at): the top 23 sections show their text; **the lower part of the window (here about the bottom 40%, Sections 286 to 301) is blank paper**, no text, until the writer scrolls so fewer are in view. A click there does nothing (no editor). `liveSections` fills the cap with the protected ids, then the sections in view in document order, so the bottom ones are dropped.
- How likely: at the owner's window and default look, measured 22 at 50% (one under the limit of 23) and 15 at 100%. Inferred, not measured: at 2560 x 1415 and 50%, a smaller document size or single spacing (10 pt single: about 55 px a section, about 25 in view), a taller window (an external or portrait display; any view over about 1,380 px at 50%), or Focus mode if it gives the view more height, puts it over: one to a few sections at the bottom blank. At 75% and above, inferred not to happen at 1415 px tall (about 17 in view at 75%).
- Options (the owner's decision; nothing chosen, cap untouched, no read-only drawing):
  - (A) Raise `LIVE_CAP` (e.g. to 40): simplest; more live editors, more memory and mount time (each mount about 107 ms median in SC-8's trial log; more mounts in the first commit).
  - (B) Keep a small minimum height in the mode only (e.g. a section's writing area at least about 4 lines, so at 50% each section is about 90 px and at most about 16 fit in 1415 px; about 26 in a 2256 px view, still over in the tall window), or make the gap between sections grow so fewer fit. A compromise on the look the owner just approved.
  - (C) Draw sections beyond the cap as read-only text (no editor) until the writer clicks them: no blank, cap kept; new work (a static renderer for each section).
  - (D) Accept it: blank only at 50% in tall windows or with small type; note it as a known limit.
- The dense case's assertion `sections in view fit the cap` (<= 23) stays as it was and fails in the tall window: `Expected: <= 23 / Received: 38`.

## The owner's rule: every section on screen is live (Q082, owner 2026-12-16 "Yes, keep them live")
- `src/editor/sectionWindow.ts` (registered with `files add`): `liveSections` takes every protected id (caret, `keep`) and every section at least partly in view, however many; only while that is fewer than `cap` does it add nearby sections, up to `cap`. So the set passes 24 only by sections on screen or protected, and as soon as fewer are on screen it is back to 24 (the pick runs on each scroll frame). `windowOverflow` is unchanged in what it returns (it still says when the union passes the cap).
- `src/editor/useSectionWindow.ts`: the first commit's list is no longer cut at `LIVE_CAP` (it holds only the sections in view by estimate, the caret's and `keep`); the ResizeObserver also watches the scroller, so a smaller window (fewer on screen) brings the set back to 24 at once. Before that, a window resize picked nothing until the next scroll: the new e2e step failed first, `back to 24 with fewer on screen / Expected: <= 24 / Received: 38` (`cap1.log`), passes after (`cap2.log`).
- No fixed upper number. Largest set produced: **39 live** (38 on screen plus the caret's far away) in the 1240 x 2400 window at 50% (`cap2.log`, Chromium; WebKit the same case passes, `webkit3.log`). At the owner's 2560 x 1415 window at 50% (the smallest zoom the toolbar offers; stored projects may hold 25 to 200%): 22 on screen, 24 live, unchanged. Inferred, not measured: at 2560 x 1415 a smaller type or single spacing at 50% gives about 25 to 26 live, and a stored 25% zoom about 29 to 32 (the 32 px gap between sections, which does not shrink with zoom, sets the floor of about 46 px a section).
- Unit cases (`sectionWindow.test.ts`), fail-first on a copy of the old `sectionWindow.ts` put back by `cp` and checked with `cmp` (`unit-failfirst.log`): `Tests  4 failed | 5 passed (9)`: "reports overflow when 21 visible + 4 distant protected exceed cap 24; all 25 stay live, no overscan" (`expected ... to have a length of 25 but got 24`), "keeps all 300 tiny visible slots live and reports overflow", "SC-8b: 30 on screen and the caret far away: 31 live, the last on screen included, nothing off screen added", "SC-8b: the set falls back to 24 at once when the screen holds fewer, the caret still kept"; the fifth new one ("exactly 24 on screen ... no overscan; 23 on screen and the caret away: 24") passes on both. After: `Tests  13 passed (13)` with scrollAnchor.
- E2E dense case: the old assertion "sections in view fit the cap (<= 23)" is replaced by: every section on screen is live with its own text; with 23 or more on screen the live count is exactly on screen plus the caret's (nothing off screen added); a click on the first and on the last section whose writing area is on screen puts the caret there; a fling up with every frame sampled shows a blank section in view for at most 1 frame; then the window shrinks to 1240 x 840 and the live count is back to <= 24. Passes in Chromium (`cap2.log`, all three sizes) and WebKit (`webkit3.log`).
- The ordinary 60-section count case keeps "never more than 24 live" (now titled "at most 24 live editors when fewer are on screen"): passes.
- Tests and notes that said "never above 24", changed here: `tests/sc-window.spec.ts` header comment, the count case's title and message, the dense case; `sectionWindow.test.ts` two cases; comments in `sectionWindow.ts` and `useSectionWindow.ts`. **Outside my files, for the coordinator:** `PLAN.md` SCD-6 ("The cap of 24 includes protected bodies. Hold the mode ... if a supported view cannot display every visible section within that limit"); `PLAN-SC.md` Interfaces line for `sectionWindow.ts` ("If their union exceeds cap, signal overflow explicitly"), SC-8 step 1 ("at rest at most `LIVE_CAP`"), SC-20 step 1 ("Require measured peak <=24 including protected"); `tests/sc-trial-bodies.spec.ts` (`maxLive <= cap` in the trial harness, which calls `liveSections` too: see the run below); `tests/sc-trial-load.spec.ts` "exactly 24 bodies held" is a forced set and not affected.

### Typing and scrolling with that many live (Chromium, three alternated runs, `cap2.log`, load 12-25)
| Run | Dense, 39 live (key to next frame median / p95; scroll frame gap median / p95) | Ordinary, 24 live |
|---|---|---|
| 1 | 69.2 / 144.3 ms; 50.1 / 183.3 ms | 28.0 / 45.8 ms; 33.3 / 50.0 ms |
| 2 | 56.7 / 83.8 ms; 50.0 / 166.7 ms | 22.2 / 26.4 ms; 16.7 / 33.4 ms |
| 3 | 65.9 / 141.0 ms; 33.4 / 233.4 ms | 31.1 / 108.1 ms; 33.3 / 83.3 ms |
Typing is clearly slower in the dense case: about 2 to 3 times (median 57-69 ms against 22-31 ms), and scrolling drops more frames. Nothing added for it, as asked.

Second series (`e2e-final2.log`, final tree, load 10-15 now, 29-39 over 5 min) with a third kind, **the same 300-section project in a 1240 x 1415 window: 24 live**:
| Run | Dense, 39 live (key median / p95; scroll gap median / p95) | Same project, 24 live | Ordinary, 24 live |
|---|---|---|---|
| 1 | 33.5 / 56.7; 33.3 / 133.3 ms | 31.1 / 54.5; 16.7 / 66.7 ms | 12.8 / 15.3; 16.7 / 16.7 ms |
| 2 | 31.2 / 41.8; 33.3 / 116.7 ms | 32.8 / 57.5; 33.3 / 100.0 ms | 12.9 / 27.9; 16.7 / 16.8 ms |
| 3 | 30.4 / 44.4; 16.7 / 66.7 ms | 30.3 / 49.5; 16.7 / 66.7 ms | 11.4 / 17.1; 16.7 / 16.7 ms |
**Reading:** typing with 39 live is the same as the same project with 24 live (about 31 ms median both); both are about 2.5 times the ordinary 60-section project. So the slowness comes with a 300-section project, not with the extra live editors (inferred cause, not traced: 300 sidebar rows and SC-8c's whole-app progress redraw). Scrolling with 39 live drops a few more frames (p95 67-133 against 67-100 ms). Provisional, a loaded Mac.

## Cmd+ArrowUp in WebKit (the opening case)
- Case "Cmd+ArrowUp puts the caret at the start, mode off and on, both views" (`webkit3.log`, WebKit): in continuous and Page view, mode off and on, the click leaves the caret at offset 3 and Cmd+ArrowUp then X gives "XS1 ..." in all four. So the key works in WebKit in and out of the mode; it is not a fault of the scrolling view.
- The opening case pressed the key right after the click, while the editor had just mounted; WebKit then had not read the click yet, so the key acted on nothing and "ABC" went in where the click had put the caret ("S1 ABC..."). This is the class of "acted before the editor caught up" that follow-up 3 fixed with `editorCaughtUp` (tests/editor-sync.ts). Test-only change: the opening case now waits for `editorCaughtUp(first)` after the click (still before the rest of the live set has arrived). Rerun in WebKit (`webkit-final.log`): the typing part now passes ("ABC" at the start); the run then failed on the new "no false typing pause" assertion with a first commit at 1,299 ms after load and a 1,397 ms gap (WebKit on a loaded Mac, mounts 179 ms median). The false pause can only happen within 400 ms of load, so the assertion now applies only when the first commit is within 400 ms (test-only). Rerun (`webkit-open.log`): `1 passed`; first commit 284 ms, gap 274 ms (under 300, close: may be tight under load in WebKit); in view ready 432 ms, all 24 at 1,725 ms. In WebKit the commits sometimes take two sections at once (2,3,5,7,...): two frames' picks folded into one React commit, inferred.

## Addition from the coordinator: the two fixes of `notes/SC-8-trace.md` (in `useSectionWindow.ts`)
Opening numbers from the trial log (Page view, 60 x 1,500 words, 2560 x 1415, Chromium, busy Mac; one run each, provisional):

| Tree | Mount, request to ready (median / p95 / max) | No typing: in view ready, all 24 ready | Gap first to second commit |
|---|---|---|---|
| Before both (`speedA.log`) | 98.9 / 133.3 / 144.0 ms | 260 ms, 1,573 ms; commits 2,5,8,...,24 | 539 ms |
| Change 1 only (`speedB.log`) | 37.1 / 52.8 / 54.0 ms | 280 ms, 1,797 ms; commits 2,3,4,...,24 | 543 ms |
| Both (`speedC.log`) | 32.9 / 51.2 / 54.4 ms | 229 ms, 1,639 ms | 83 ms |

1. **`FILL_PER_FRAME` 3 -> 1.** Each frame now holds one short mount (median 33-37 ms against 99 ms). Sections in view are not paced (they were never in the fill's limit): new case in the dense runs at 2560 x 1415, a fling up of 9,000 px with every frame sampled, "longest run of frames with a blank section in view": 1 at 50% and 1 at 100% (`speedB.log`, `speedC.log`; limit 3). Typing at once still loses nothing and pauses the fill (opening case passes; its commit list shows the pause: 13,15,18).
2. **`lastKey` starts at -Infinity.** New assertion in the opening case (no typing): the second commit comes within 300 ms of the first. Fails first: `speedA.log` and `speedB.log` `Expected: < 300 / Received: 538.5` and `543.4`; after: 83 ms (`speedC.log`, passes).
- The total time to all 24 did not drop in these runs (1,573 -> 1,639 ms; the trace saw 1,235 -> 791-909 ms on medians of three). One run each on a loaded Mac: not a finding either way.
- The sidebar progress redraw (SC-8c, `src/components/scrollspy.ts`) not touched.
- Earlier note: a fling assertion "every section in view is in the first commit after the fling" was tried first and was wrong (the wheel scroll arrives over several frames, and at 50% the first fling hit the end); replaced by the per-frame sampler above.

## Card says / code says
- Card: "show its placeholder text". Code: the editor's placeholder is the empty text (`Placeholder.configure({ placeholder: "" })`, `src/editor/useSectionEditor.ts`), in and out of the mode; the case checks the empty section has `p.is-editor-empty[data-placeholder=""]` and takes the caret. Nothing visible to show.
- Card registers `src/styles.css`; the rule could not be deleted there (the single editor keeps it), so the mode's zero is in `editor.css`. The click fix needed `src/editor/WriterShell.tsx` (added), not `blankClick.ts`.

## Pictures (looked at)
`node_modules/.cache/personal-word-beta/v7/SC-8b/sc-window-pictures-three-s-c512b-ws-two-sizes-light-and-dark/short-<continuous|pages>-<2560x1415|1240x840>-<light|dark>.png`. Start: three sections (Line 1., empty, Line 3.), caret clicked into the empty Section 2. Question: "Is a short section followed by one quiet gap (continuous) or its own sheet (Page view)?" Looked at continuous 2560 x 1415 light and 1240 x 840 dark (Line 1., one empty line's room, Line 3., ordinary gaps, nothing below), Page view 1240 x 840 dark (Section 2 on its own sheet after Section 1's sheet and the desk gap). Dense pictures `dense-<size>-<zoom>.png` beside the dense cases.

## Check output (final tree; all after the last product change; the last test-only edit is the opening case's 400 ms condition)
- TSC `npx tsc -b`: exit 0, no output. Spec type check (brief's command) on `tests/sc-window.spec.ts`: exit 0, no output (the two base-tree errors the brief names are in other files and were not reported for this file).
- BUDGET, RATCHET, GUARDS, UNIT together (`src/layoutPrimitives.test.ts src/fileSize.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/editor/sectionWindow.test.ts src/editor/scrollAnchor.test.ts`): `Test Files  7 passed (7)` / `Tests  51 passed (51)`, 0 skipped. UNIT alone: sectionWindow 10 (+5 new or changed), scrollAnchor 3 unchanged.
- E2E Chromium, the card's line plus `tests/sc-trial-bodies.spec.ts` (it calls `liveSections` too), trial build (`e2e-final2.log`): `Running 135 tests using 3 workers` / `135 passed (6.9m)`, 0 skipped, `slot 1 released (SC-8b) status=0`. By file: sc-window 20, sc-bodies 9, sc-off 4, scrollspy 64, w0-writer-shape 7, w0-editor-area 1, sc-trial-bodies 30. (SC-8 had sc-window 10.)
- New sc-window cases (titles): the 8 listed above plus "Cmd+ArrowUp puts the caret at the start, mode off and on, both views" and "speed: typing and steady scrolling, dense beside ordinary, three alternated runs" (no limit, numbers only); the three dense cases (one per size).
- E2E WebKit, sc-window without the speed case (`webkit-final.log`): `1 failed` / `18 passed (6.8m)`; the failure is the 400 ms condition described above; the opening case rerun after the test-only fix `webkit-open.log`: `1 passed (15.4s)`. Dense in WebKit with the owner's rule: all three sizes pass (`webkit3.log`, `4 passed (2.8m)` with the key case).
- SHOTS: listed under Pictures; the tall-window dense picture after the rule (`dense-1240x2400-50.png`, final run) looked at: every line from 264 to 300 drawn, no blank paper.

## Mac-only check (not run)
- In the Mac app with the mode on: a manuscript of 300 one-line sections at 50% in a full-screen window, scroll fast: no section on screen is blank; type in one: compare the feel with an ordinary manuscript.
- In the Mac app with the mode on: a manuscript of short sections at 100% and 50%: one gap after each short section; click in the gaps and below the last section; the caret goes to the section above. At 50% in a full-screen window, count whether any section at the bottom is blank.

## Document lines
- None (the mode has no switch until SC-18).
