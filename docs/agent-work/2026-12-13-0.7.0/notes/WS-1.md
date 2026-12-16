# WS-1 -- Fit the workspace (w1d-opus-a)

## Progress
- 04:15 EST claimed and started T939 after T828 FX-7 freed src/App.tsx; registered src/app/useFloatLayout.ts. Copies of the four product files as found (App.tsx, ProjectSidebar.tsx, useFloatLayout.ts, asideResizer.tsx; App and ProjectSidebar already carry other cards' uncommitted edits) kept in the scratchpad `ws1-before/` for the fail-first build.
- Plan: spec first (step 1), then steps 2-6; one slot run that builds the untouched files first (fail-first), then the changed files (acceptance + pictures).

- Run 2 (`WS-1-logs/slot2.log`, slot 1 04:58-05:00): fail-first (h)/(i)/(i2) 2 passed, 4 failed as expected; acceptance 20 passed. Product files back in place (cmp with `WS-1-logs/after/` identical). Checks rerun: all pass. Ready for review.
- After review by the advisor: (j) now seeds 30 sections so the sidebar list really scrolls (12 do not overflow at 1600 x 900; card difference) and asserts the list starts scrolled; new case (m) for the keyboard-focus tuck (the keep-shown check moved to a layout effect so the reveal lands before focus leaves the inert sidebar); `sidebarPinned` added to `floatKey` in useFloatLayout so the floating fit re-measures when the stored pin changes; `run.sh` retired. Run 3 (`WS-1-logs/run3.sh`, log `slot3.log`): one build with the keep-shown line removed for (m)'s fail-first (restored by trap; final copy in `WS-1-logs/ProjectSidebar.final.tsx`), then the card's E2E command.

## For the coordinator
- **Step 5 difference (REPOINT-0, as the launch message said):** `dockedRoom` and `noticeClear` both live in `src/app/useFloatLayout.ts`, which takes one `asideWidth`. And `useWorkspaceFit` needs `floatFit.fits`, which `useFloatLayout` produces, so the hook cannot run first. Done instead: `useFloatLayout` keeps the stored `asideWidth` for `dockedRoom`; it gains one input, `sidebarPinned` (the stored pin from App's dock state), replacing the `.is-pinned` class read (absent while tucked); and its `noticeClear` is now a function of the panel's drawn width, which App calls with `workspace.panelWidth ?? asideWidth`. Same behaviour the card asks for, one call order that works.
- App holds the stored dock in state (`dock`, seeded from `readSidebarPreferences`, updated by `ProjectSidebar`'s `onDock`) and passes it to the hook, so `WorkspaceFit` keeps exactly the interface's members. `panesOf(split)` and `pdfBesideChoice` (step 6's decision, pure) live in `src/app/useWorkspaceFit.ts` to keep App small (App.tsx 2296 -> 2318 lines, budget 2394).
- The `asideResizer` element was built in App before the hook runs, so it is now drawn inline where it was placed (same element, now with the fitted width and `choosePanel`).
- Stop-and-ask "a tuck would hide a sidebar control that has keyboard focus": handled as W3's unpinned behaviour: when a tuck comes while a sidebar control has keyboard focus (`:focus-visible`), the sidebar stays shown as an overlay until Escape or focus leaves; a mouse click (no keyboard focus) tucks at once. Inferred default; please confirm.
- (j) caret: the caret's line moved 2 px at 1240 (378 -> 376), exactly the card's limit; it comes from the 815/816 scale (0.999) and so would grow further down a long section (inferred, not measured). The card's stop-and-ask names the caret's line, so I flag it rather than call it clean.
- Mac hand-test lines to add: (1) with a writer and a PDF at about 85% (for example 1440 wide, Research closed), drag the split divider slowly: the sidebar may tuck mid-drag and the divider then measures against a wider box -- check it does not jump; (2) with Research open near 1389 wide, drag the sidebar's width: the tuck may come mid-drag.
- With the floating citation card showing (floating on, one pane, Research chosen), `openPdfBeside` predicts with the stored panel width although no panel is drawn; after the split opens the card cannot show, so the panel would be drawn and the prediction matches what follows (inferred).
- "No first-paint flap" is inferred: the row is first measured in a layout effect, but (d) counts only after Research opens.
- W3 under W25: a bring-back that would leave a pane under 112 px keeps the sidebar tucked and shows it as an overlay (the sidebar reveals itself after asking; if the dock happens, the reveal is dropped).
- Step 1 done: `tests/ws-fit.spec.ts` (cases a-l, the (h) parts as four separate tests, pictures in two tests per scheme). Tests-only TSC: exit 0.
- Steps 2-6 done (see What changed). TSC clean; UNIT workspaceFit 7 passed; BUDGET 3, GUARDS 33, RATCHET 2 passed.
- Slot run queued: `node_modules/.cache/personal-word-beta/v7/WS-1-logs/run.sh` builds the three behaviour files as found (App.tsx, ProjectSidebar.tsx, useFloatLayout.ts from `WS-1-logs/before/`) for the fail-first, restores the WS-1 files, then builds and runs again. **(EXPIRED after run 2 -- do not use; the files have changed since and `run.sh` now exits at once.)** If this run is killed mid-swap, restore with: `cp node_modules/.cache/personal-word-beta/v7/WS-1-logs/after/App.tsx src/App.tsx; cp node_modules/.cache/personal-word-beta/v7/WS-1-logs/after/ProjectSidebar.tsx src/components/ProjectSidebar.tsx; cp node_modules/.cache/personal-word-beta/v7/WS-1-logs/after/useFloatLayout.ts src/app/useFloatLayout.ts`.

## What changed
- `src/app/asideResizer.tsx`: `asideMin` renamed and exported as `ASIDE_MIN` (260); `clampAside` unchanged.
- `src/app/useWorkspaceFit.ts` (new): `useWorkspaceFit` measures the `.app` row with a ResizeObserver (first measure in a layout effect, so no first-paint flap), takes the stored dock, `floatFits`, the panes, page width, zoom and the stored panel width (null when no panel); `sidebarDocked = pinned && !floatFits`; session `override` (`bringBack`, cleared by a window `resize` and whenever no tuck is needed) refits with `rowWidth - sidebarWidth` and `sidebarDocked: false`; session `panelChosen` (`choosePanel`, cleared by `resize`) keeps the stored width by passing it as `panelMin` (one writer only; W25 first); `predict` runs `fitWorkspace` on the measured row and dock. No setter of a stored preference is called. Also `panesOf(split)` (shares from `shares()`, writing = entry pane) and `pdfBesideChoice` (W17).
- `src/components/ProjectSidebar.tsx`: props `tucked`, `onBringBack`, `onDock`. A derived `docked = prefs.pinned && !tucked` replaces `prefs.pinned` at every read site (shell class, edge strip, Escape, `expanded`, the reveal ref, the pin button). While tucked: classes `is-overlay is-tucked`; the toggle and reveal events and the pin button call `onBringBack` (never `setPrefs`); the pin button reads "Pin sidebar", `aria-pressed` false. `onDock(prefs)` from the existing prefs effect.
- `src/app/useFloatLayout.ts`: input `sidebarPinned`; `noticeClear(panelWidth)` (see For the coordinator).
- `src/App.tsx`: `appRef` on `.app`; `dock` state; `useWorkspaceFit` after `useFloatLayout` with `panesOf(split)`, `paperGeometry(pageLayout).width`, `pageLayout.zoom`, and the stored `asideWidth` while Fragments or the Research panel (not the card) is open; both asides, the resizer and the notice use `workspace.panelWidth`; the resizer calls `workspace.choosePanel()` before `setAsideWidth`; `openPdfBeside` builds the proposed split with `openBeside(...)` first, returns if absent, asks `pdfBesideChoice` (one writer: `workspace.predict` >= 85% keeps Research; a real third pane with two writers: `thirdPaneFits` on the old split with row less the stored docked sidebar and Research + 3 px, then without Research, else the existing refusal notice and nothing changes; a replacement keeps Research), then commits the split and the destination together. `refuseThirdPane` stays for entries.
- Run 1 (log `WS-1-logs/slot.log`, slot 1 04:26-04:42): fail-first on the files as found, then acceptance 17 passed / 3 failed. All three failures were test faults: (c) and (l) clicked the Research heading of a sidebar that was already tucked at 900 (now shown from its edge first, as a writer would); (i2)'s second part opened its new split at the quarter ratio the first part had saved, where a third pane is rightly refused (now evened to 0.49 first). In the fail-first part (i), (i2) and the (h) admission case also stopped on test faults (the PDF's sidebar row is named after the file; only one source form is open at a time), fixed before acceptance. Run 2 repeats the fail-first for (h), (i), (i2) only, then the whole spec.

## Pictures (step 8; light and dark; `node_modules/.cache/personal-word-beta/v7/WS-1/ws-fit-pictures-*/ws1-*.png`)
| File | Window, start, action | Question |
|---|---|---|
| ws1-2560x1415-research-<scheme> | 2560 x 1415, new project, Research opened, nothing else | Is the sidebar there and the page full size? |
| ws1-1240x840-research-after-1600-<scheme> | 1240 x 840, Research open, after resizing from 2560 through 1600 (the slide has finished) | Is the sidebar tucked, and is the same section open? |
| ws1-1240x840-toggle-sidebar-<scheme> | the same, then the top bar's "Toggle sidebar" | Is the sidebar back, docked, and the page smaller? |
| ws1-862x682-research-<scheme>, ws1-850x600-research-<scheme> | then resized to 862 x 682 and 850 x 600 | Can you see Close research, and how wide is the page? |
| ws1-1440x900-pdf-beside-<scheme> | 1440 x 900, Research closed, the PDF's sidebar row "Open beside" (PDF drawn) | Is the sidebar tucked and what does the zoom control say? |
Note: after "Toggle sidebar" at 1240 the window is resized again (to 862), which ends the hand choice, so the 862 and 850 pictures show the sidebar tucked again (W4).

## Document lines
- The fit rule, on the panes' real widths: with one writing pane, when the page would be drawn under 85% the sidebar tucks, and if it is still under 85% the Research or Fragments panel narrows only as far as the page needs (never under 260 px); with two or more writing panes nothing changes unless a pane would be narrower than 112 px.
- Resizing changes no saved choice.

## Fail-first
On the three behaviour files as found (App.tsx, ProjectSidebar.tsx, useFloatLayout.ts swapped in for one build; `useWorkspaceFit.ts` and the `ASIDE_MIN` export present but unused). Run 1 (`WS-1-logs/slot.log`) for the whole spec, run 2 (`WS-1-logs/slot2.log`) again for (h), (i), (i2) after their test faults were fixed:
- (a) fails: `Expected pattern: /is-overlay/ Received string: "sidebar-shell is-pinned is-revealed"` (sidebar docked, page 545 px).
- (c) fails: `.research-aside` width `Expected: "260px" Received: "390px"`.
- (d) fails: the change counts are not `{ tuck: 2, panel: 2 }` (nothing tucks or narrows).
- (g) fails: `.research-aside` not found after Open beside (Research closed).
- (i) fails (run 2): `Expected pattern: /is-overlay/ Received string: "sidebar-shell is-pinned is-revealed"` (no tuck beside a PDF).
- (i2) fails (run 2): `.research-aside` not found right after the first Open beside at 2560 (Research closed by Open beside).
- (l) fails: panel 390, not 260.
- (h), recorded separately: existing splits at 1280 passes (nothing changed before either); admission at 1702 fails at the replacement step (the replacing PDF closed Research); admission at 2560 fails (Research closed); refusal at 1240 passes (refused before too).
- (j) failed before only because nothing tucked at 1240; (k) failed before only because nothing tucked.

## Acceptance -- final: run 3 (`WS-1-logs/slot3.log`, the card's E2E command, slot 1 05:19-05:23:20)
```
  21 passed (1.1m)
test-slot: 05:23:20 slot 1 released (WS-1) status=0
```
tests/ws-fit.spec.ts: 21 executed, 0 skipped: the 20 titles below plus "(m) a tuck while a sidebar control has keyboard focus keeps the sidebar shown and the focus where it is". (m) fail-first (same run, one build with the keep-shown line removed, restored by trap, `cmp` identical after): `✘ (m) ... Error: expect(locator).toBeVisible() failed  Expected: visible  Received: hidden` at the sidebar check. (j) in run 3 with 30 sections: list `scrollTop` 201 at start, 201 while tucked and shown at 1240, 201 back at 1600; section "Part 6", caret line 378 / 376 / 378, text unchanged. ProjectSidebar.tsx after the run is identical to `WS-1-logs/ProjectSidebar.final.tsx`.

## Acceptance -- run 2 (`WS-1-logs/slot2.log`, slot 1 to 05:00:27; superseded by run 3)
```
  20 passed (56.2s)
test-slot: 05:00:27 slot 1 released (WS-1) status=0
```
tests/ws-fit.spec.ts (new spec): 20 executed, 0 skipped. Titles: (a) at 1240 x 840 with Research open the sidebar tucks and the page is drawn full size; (b) at 1440 x 900 with Research open nothing tucks; (c) at 900 x 700 the panel narrows to 260 and the page is at least 600 px; (d, e) resizing through the sizes and back flaps nothing and changes no saved value; (f) while tucked, Toggle sidebar docks the sidebar for the session and saves nothing; a resize tucks it again; (g) at 2560 x 1415 Open beside on a PDF with an even divider keeps the Research panel; (g2) at 2560 x 1415 with the writer at a quarter, Open beside on a PDF closes Research; (h) existing splits: at 1280 x 800 two writers keep the sidebar docked, with and without Research; (h) admission and replacement: at 1702 x 1000 a PDF added to two writers closes Research; a PDF replacing it keeps Research; (h) admission at 2560 x 1415: a PDF added to two writers keeps Research; (h) refusal at 1240 x 840: no room for a third pane leaves the panel and the split alone; (i) at 1440 x 900 a PDF beside the text tucks the sidebar and the page is drawn at 84.3%; (i2) a PDF replacing a pane: at 2560 the writer at a quarter loses Research; at 1702 three full panes tuck nothing; (j) return journey: 1600 to 1240 and back keeps the section, the caret's line and the sidebar list; (k) after a tuck and Toggle sidebar, Tab reaches the Sidebar width separator and its ring is drawn; (l) at 900 x 700 a deliberate resize of the narrowed panel holds until the next window resize; pictures (light|dark): Research at 2560, 1240 after 1600, Toggle sidebar, 862 and 850; pictures (light|dark): 1440 x 900 with a PDF beside.

Drawn against predicted (the stop-and-ask "more than 2 px"): 1240 Research 815 (Context 815); 1440 Research 745 (745); 900 605 (605); 850 555 (555); 1280 tucked 816; (i) 688.0 drawn, `fitWorkspace` 0.8431 x 816 = 688.0; (i2) 608 drawn, `paneWidths[0]` 640 - 32 = 608. None differs. The split `openPdfBeside` opens is the same object `pdfBesideChoice`/`predict` were given. No sheet clipped in any case. Flap test: `{"tuck":2,"panel":2}`, no change in any 10 quiet frames; localStorage identical before and after.
(h) records: existing 1280 two writers 473 px pages docked; with Research 277 px each, docked, panel 390 (nothing changes, decision 21). Admission 1702: Research closed, sidebar docked, three panes (445 px pages); replacement: Research kept (390), docked. Admission 2560: Research kept, 600 px pages. Refusal 1240: notice "A third pane needs at least 420 px for each pane.", two panes, panel 390.
(j) record (run 2, 12 sections): section "Part 6", caret's line top 378 px at 1600, 376 at 1240 (within 2), 378 back at 1600; text unchanged; the list did not overflow (`scrollTop` 0), so run 3 uses 30 sections (see above).
(k) record: Shift+Tab from "Toggle sidebar" reaches "Sidebar width"; `:focus-visible`, outline `solid 2px`.
(l) record: 308 px after three ArrowLeft, held over 10 frames, page at 68.3%; stored `personal-word.asidePanelWidth` "308"; a resize to 890 narrows it to 260 again; stored value still "308".

## Checks (last lines)
- TSC `npx tsc -b`: exit 0, no output. Tests-only TSC on tests/ws-fit.spec.ts: exit 0.
- UNIT `npm test -- src/app/workspaceFit.test.ts`: `Tests  7 passed (7)` (unchanged file).
- BUDGET: `Tests  3 passed (3)`. GUARDS: `Tests  33 passed (33)`. RATCHET: `Tests  2 passed (2)` (App.tsx 2318 lines, budget 2394).
- SHOTS: 12 pictures, table above. The 2560 picture is taken while the Research panel's entrance fade is still running (the panel looks faint); the sidebar and the full-size page, which the question asks about, are clear.
- E2E: as above.

## Mac-only check
The tuck, the panel width and Toggle sidebar are plain layout and state, but WebKit draws the sidebar's slide and the `.editor-paper` CSS zoom: in the Mac app at 1240 x 840 open Research and check the sidebar tucks and the page reads 100%; press Toggle sidebar and check it docks; resize the window and check it tucks again.
