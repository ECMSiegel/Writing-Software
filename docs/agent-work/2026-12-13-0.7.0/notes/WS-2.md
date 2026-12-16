# WS-2 -- The working column on a wide window (T975, w1d-opus-l)

## Base for the reviewer (Decision 3)
Files this card changes that an approved card of Wave 1 already changed; diff against these copies, not against HEAD:
- `src/components/layout.css` = `notes/approved/PJ-2/src/components/layout.css` (cmp: same before my edit)
- `src/editor/FormatBar.tsx` = `notes/approved/FX-21/src/editor/FormatBar.tsx` (cmp: same before my edit)
- `src/app/Topbar.tsx` = `notes/approved/KB-14/src/app/Topbar.tsx` (cmp: same before my edit)
- `src/components/PaneFooter.tsx`, `src/editor/FindBar.tsx`: no approved copy; HEAD is the base.

## Specs found
Step 6's grep run again on 2026-12-15 (spec names `topbar`, `format-bar`, `pane-footer` or the Find bar, and sets a viewport wider than 1420): spec files new since 2026-12-13, added to the run as `found` (none edited): tests/mn-menu-focus.spec.ts, tests/rd-headings-matrix.spec.ts, tests/rd-read-paper.spec.ts, tests/tb-bar-width.spec.ts, tests/tb-more-panels.spec.ts, tests/tb-paragraph-box.spec.ts, tests/tb-prose-rows.spec.ts, tests/w0-writer-shape.spec.ts, tests/ws-active-pane.spec.ts, tests/ws-resizer-ring.spec.ts. My grep is looser than the card's (any string match, any width over 1420 anywhere in the file), so it also lists older files the card's list leaves out; run too, not edited: tests/command-palette.spec.ts, tests/my-defaults.spec.ts, tests/my-focus.spec.ts, tests/my-format.spec.ts, tests/my-images.spec.ts, tests/notice.spec.ts, tests/writing-aids.spec.ts, tests/layout-gallery.spec.ts.

## Card says / code says (Decision 9)
- Step 1 (b)/(c) "last group's right": the end group is `.toolbar-group.is-end.flush-end`, whose negative end margin puts its icon ink (not its box) on the bar's content edge, so its box runs (28 - 16) / 2 = 6 px past the band. The spec reads the last group's right as its margin-box right (box right + computed `margin-right`), which is the band's edge. Not a product question.
- Step 1 (f) "its key read from the shortcuts registry": no spec imports `src/actions` (it pulls in the editor modules). The spec reads the `defaultChord` of `edit.find` from `src/actions/defs/find.ts` as text. A user override of the key is not covered.

- Step 1 (b) as written ("the centre of the format bar's content box (first group's left to last group's right)") passes on the untouched tree: the end group is pushed right by `margin-left: auto`, so first-group-left to last-group-right is the whole bar, whose centre is the paper's centre anyway (fail-first log: groups 294..2536, paper centre 1415 = (294 + 2536) / 2). (c) and (f) passed there for the same reason (every bar was full width, so all edges agreed). What does fail on the untouched tree is the band's width: the spec adds `slack` (the auto margin before the end group) <= 12 px, i.e. the band is as wide as the groups (2 px guard + the end group's 6 px flush margin + rounding), checked in (a), (e), (f), (i). Card's fail-first prediction "(b), (c) and (f) fail" did not hold; (d) and (e) failed instead (below).

## What changed
- `src/components/layout.css`: `.work-column { padding-inline: max(var(--edge), calc((100% - var(--work-column-width, 100%)) / 2)); }` after `.bar-main` (step 2; unset variable = the bar's own edge).
- `src/editor/FormatBar.tsx`: in `fitToolbar`, while the bar is this pane's own (`toolbarTarget === undefined`), the width with every group (`ALWAYS_VISIBLE` + `OVERFLOW_ORDER` and the gaps, as the k = 0 sum; the larger of the rounded `offsetWidth` sum and the unrounded box widths, ceiled) + 2 px (W6) is set on `bar.closest(".workspace")` as `--work-column-width`, written only when it changes (no render loop: the band's padding changes no group width, and the second measure writes nothing). Removed when `showToolbar` is false, when `toolbarTarget` is set (split view) and on unmount, and only by the instance that set it (`columnHost`). The bar's ResizeObserver also observes each group, so an interface-font change re-measures the band (the dock's hover grow is a transform and resizes nothing). Class `work-column` on the bar's root.
- `src/app/Topbar.tsx` (`<header>`), `src/components/PaneFooter.tsx` (`<footer>`, all sides; the variable is unset in split view), `src/editor/FindBar.tsx` (both `.bar` rows): class `work-column` (step 4). Focus mode's hidden bar stays mounted, so the band stays (W5).
- No layout budget number, no file-size number changed.

## Fail-first (untouched `src/`, spec as first written; log `v7/WS-2-logs/failfirst.log`, slot 2, build done 16:42:53 before any `src/` edit)
```
WS-2 measure 2560 {"groupLeft":294,"groupRight":2536,"bandLeft":294,"bandRight":2536,"more":0,"overflow":0,"paperCentre":1415,"topLeft":294,"topRight":2536,"footLeft":294,"footRight":2536,"paddings":[["24px","24px"],["24px","24px"],["24px","24px"]]}
  ✘  2 tests/ws-work-column.spec.ts:80:1 › (d) at 1240 x 840 and in split view at 2560 every bar keeps the 24 px edge
  ✘  3 tests/ws-work-column.spec.ts:103:1 › (e) hiding a toolbar group narrows the band and still shows no More
    Expected: < 2232
    Received:   2242
  2 failed
  6 passed (52.7s)
```
- (e) fails for the real cause: on the untouched tree the band is the whole bar (2242 px at 2560, x 294 to 2536, as the card says), so hiding a group narrows nothing.
- (d) failed on a spec fault, not the cause (it looked for every `.split-pane` to go after closing one pane; one stays): repaired to the route `tests/split-view.spec.ts` uses ("Close right pane", the right pane gone).
- The `slack` assertion (see "Card says / code says") was added after this run, so it was shown failing on a doctored copy: the spec with one temporary line in `start()` that puts the untouched tree's full-width bars back (`page.addStyleTag(".work-column { padding-inline: var(--edge) !important; }")`), case (a) only, then the real spec restored and cmp-checked, then the whole file. One slot run, slot 1, build done 17:14:36, released 17:15:41, log `v7/WS-2-logs/final.log` (outputs `v7/WS-2-doctor`, `v7/WS-2-final`):
  ```
  === DOCTORED (a) ===
  ✘  1 tests/ws-work-column.spec.ts:71:1 › (a)-(c) at 2560 the top bar, the formatting bar and the footer share one band centred over the page
    Expected: <= 12
    Received:    1036
  1 failed
  RESTORED cmp ok
  === WHOLE FILE ===
  Running 12 tests using 1 worker
  12 passed (49.4s)
  ```

## Checks (Decision 18)
- TSC: `npx tsc -b` -- exit 0, no output.
- BUDGET + GUARDS + RATCHET in one call: `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts src/fileSize.test.ts` -- `Test Files  5 passed (5)`, `Tests  38 passed (38)`.
- Test-file TSC (brief's command) on tests/ws-work-column.spec.ts: no output.
- E2E (card list + found), one slot run, slot 1, build done 16:49:48, released 17:06:22, log `v7/WS-2-logs/accept.log`, output `v7/WS-2`:
  ```
  Running 520 tests using 3 workers
    7 failed
    75 skipped
    438 passed (16.5m)
  ```
  - tests/ws-work-column.spec.ts: 12 passed (8 cases + 4 SHOTS), 0 skipped (new spec). Edited after this run ((a) now opens at 1240 and widens, so the Decision 17 check spans the band appearing; `start()` waits for the band; (i) logs slack); the whole file ran again after the edit: 12 passed (final.log above). New case titles: "(a)-(c) at 2560 the top bar, the formatting bar and the footer share one band centred over the page", "(d) at 1240 x 840 and in split view at 2560 every bar keeps the 24 px edge", "(e) hiding a toolbar group narrows the band and still shows no More", "(f) Find and Replace rows take the band; the page does not move when they open and close", "(g) the Saved and Export popovers open beside their triggers in the band, whole, and Escape moves nothing", "(h) hovering the first icon of each group moves neither the band nor the paper", "(i) switching the interface font to Futura re-measures the band", "(j) Focus mode with Hide the toolbar: the top bar and footer keep the band and the page stays", and "SHOTS {plain,color} {light,dark}: ..." x4.
  - (i) honestly: `WS-2 band System 1214 slack 8 Futura 1214 slack 8` -- the group widths did not change with Futura (the bar's text sits in fixed-width dropdowns; its labels are hidden), so (i) shows the band still fits with no More under Futura, not that a re-measure happened. The groups' ResizeObserver is what would re-measure; not exercised by a width change here. Its log line at 2560: `groupLeft 808, groupRight 2022, slack 8, more 0, overflow 0, paperCentre 1415, topLeft 808, topRight 2022, footLeft 808, footRight 2022, paddings 538 px each`; band System 1214, Futura 1214.
  - Skipped 75, counted per file from the log's skip lines: command-palette 4, layout-gallery 49, layout-invariants 6, my-focus 12, my-third-pane 4 -- each BASELINE.md's count for that file.
  - The 7 failures, none WS-2's (for the coordinator):
    - tests/tb-prose-rows.spec.ts x5 (:28 and :60 at 850/862 light and dark): TB-7's own new spec (T934, agent-cab3, in progress; its notes say its E2E is outstanding). Errors: `panelMinWidth` "0px" not "360px", long message lines 9 not 3 -- TB-7's product change is not in yet.
    - tests/layout-invariants.spec.ts:239 T3 "prose issue rows contain their text" (1600 x 900): message line counts all 1, expected a 3-line wrap -- the Prose check popover is now wider (popover-bounds below: width +100), which is TB-7's work in progress in `src/components/ProseIssues.tsx` (git diff shows it changed; owner T934). The band moves the popover's trigger sideways at 1600, not its width.
    - tests/popover-bounds.spec.ts:167 "toolbar popovers keep their recorded untouched-tree placement" (1440 x 900): Prose check x and width +100 (TB-7), Page setup x/width +28.8, height +34 (TB-6, approved 21:16, `src/toolbar/groups/setup.tsx` changed; the fixture `tests/fixtures/popover-baseline-rects.json` was not updated). At 1440 the band is off: the writer is 1170 wide, under the 1214 + 48 the band needs, so the bars keep their 24 px edge and WS-2 moves nothing there.
  - Every other file in the list passed whole.

## SHOTS (Decision 8; `v7/WS-2/ws-work-column-SHOTS-{plain,color}-*/`, light and dark each)
Each set: `2560-rest` ("Do the top bar, the formatting bar and the footer start and end at the same x, over the page?"), `2560-hover` (an icon hovered) and `2560-focus` (keyboard focus in the bar via Show formatting bar) ("Has anything moved?"), `2560-find-replace` (60-character query, Replace open: "Are the find rows in the same band, and is the page where it was?"), `2560-saved-popover`, `2560-export-popover` (60-character project title: "Is each popover beside its trigger and whole?"), `1240x840-rest`, `862x682-rest`, `850x600-rest` ("Are the bars full width?"). Starting state: new project, Page view, one pane, sidebar docked at 2560, three sentences of text.
The narrow "rest" pictures carry Export's focus ring left by the Escape that closed its popover (keyboard focus returns to its trigger). Looked at (by me): plain light 2560-find-replace -- top bar, format bar, both find rows and footer all run x 808 to 2022, the page centred under them at 1415; color dark 2560-export-popover -- the popover's right edge meets Export's at 2021, whole; color dark 850x600 -- sidebar tucked, every bar full width at its 24 px edge. Before-picture (untouched tree): `v7/WS-2-ff/ws-work-column--a---c-at-2-aec04--band-centred-over-the-page/band-2560-light.png` -- every bar full width, groups from x 294, Export at the window's right. Seen, not WS-2's: a strip under the desk (y about 1200 to 1380) is drawn in the paper colour; it is in the before-picture too.

## Mac-only check
- On the Mac at 2560 x 1415 (the owner's window): the top bar, formatting bar, Find rows and footer start and end at the same x, centred over the page; at 1240 x 840 and in split view the bars run full width. WebKit was not run for this card (no WEBKIT on its Acceptance line).

## Document lines
- On a window wider than the formatting bar, the top bar, the formatting bar, the Find rows and the footer sit in one band centred over the page, as wide as the formatting bar with every group; full width in split view and narrower windows; opening Find moves nothing sideways.

## Other checks of the design
- The Research and Fragment asides sit outside `main.workspace` (App.tsx: `</main>` comes before `AsideResizer`/`FragmentAside`), so the top bar, the writer and the footer share one box: the `100%` in `.work-column` resolves to the same width for all of them.
- W5 (Read, Bibliography, Comments keep full-width bars): `MainPane` renders `EditorArea` only in the last branch of its ternary, so on those pages the writer and its `FormatBar` unmount and the unmount cleanup removes the variable. Not covered by a test.
- "Specs found": no existing spec was edited, so none is registered on T975; the found files ran in the one acceptance command beside the card's list.

## Status
CLAIMED (Chromium). Nothing saved by looking: (a) checks localStorage outside the project is unchanged after the band appears (Decision 17).
