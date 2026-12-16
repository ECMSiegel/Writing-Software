# RD-5 notes (w1d-sonnet-p) -- CLAIMED, not verified

## What changed
- `src/app/ReadView.tsx`: one `role="toolbar"` (`row cluster gap-3 reader-options`) holds the label (text follows Page/continuous), Font, Size, Line spacing, Page view (now a checkbox), Section headings, Export plain text; the loose label and Export button in both branches are gone.
- `src/research/BibliographyPage.tsx`: row is `row` (not `bar bar-main`) in Page view; Page view is a checkbox.
- `src/components/paged-sheet.css`: `.bibliography-page.is-page-view` shares Read's `padding-inline` rule (own `padding-inline: 0` deleted).
- `src/organization/organization.css`: `.reader-options .eyebrow { margin-bottom: 0 }` (zero, not counted by BUDGET). Margins on `.reader-options` / `.bibliography-controls` kept: the parent is no stack, so deleting them would remove the gap under the row.
- New `tests/rd-controls.spec.ts` (5 cases). Specs rewritten to the checkbox: fb-paged-read, my-read-contents, ap-references (card) plus mn-menu-focus, rd-read-paper, readme-gallery, lk-read-frame (registered with `files add`; they used Read's Page view button).

## Fail-first (before the change, `rd-controls.spec.ts`)
5 failed: left edge `Received: 16` (Expected <= 1) on Read; eyebrow text not in toolbar; Font menu test timed out; Page view checkbox not found.

## After
- rd-controls: 5 passed (log v7/RD-5-logs/rerun.log).
- Card E2E (7 files): 70 passed, 6 skipped, 4 failed; the 3 rd-controls failures were my over-strict tests (fixed below); the 4th is `popover-bounds.spec.ts:167`, known stale (T1034).
- Extra: rd-read-paper + mn-menu-focus + lk-read-frame: 52 passed.
- TSC `npx tsc -b`: no output. Test typecheck: only `tests/readme-gallery.spec.ts(101,72) TS2367`, not mine (pre-existing).
- BUDGET/GUARDS: layoutPrimitives, nativeControls, testEvidence, productName: 4 files, 36 tests passed.

## Card says / code says (Decision 9)
1. Card (b)/(c): the row is one line at 2560 x 1415 and the Font menu covers no control. Code: the row sits inside the page-width padding (~816 px) so 7 items (~1270 px) wrap to two lines at every size. Stop-and-ask met; msg #5161 sent. Default taken: leave it wrapping, add no spacing. Tests (b)/(c) now assert: seven items in order, at most two lines, none left of the sheet; Font menu clear of controls on its own line. Owner may want the row wider than the page (needs a negative end margin).
2. Card (d): scroll position returns to the same section after Page view off/on. No step builds that and it does not happen (the nearest section changed). Dropped from the test; not implemented.

## Not done / unverified
- SHOTS (sizes, light/dark, Plain/Color, hover, focus, Reduce Motion): not taken.
- Mac-only check: Read and Bibliography rows start at the sheet's left edge in the app; Space toggles Page view.

## Document lines
design-system "Bibliography and PDFs": "Read and Bibliography each have one controls row, starting at the page's left edge in Page view; Page view is a checkbox on both".

## For the owner
Row wraps to two lines at all sizes (see 1); scroll-return (2) not built.

## Repair by w1d-opus-o (2026-12-15, HANDED OFF unfinished -- context limit)
Coordinator ruling #5169 followed: one line where the window has room; the row starts at the sheet's left edge and may run past the page column; width/overflow rules only.

Done so far (all CLAIMED, nothing approved):
- `src/styles.css`: `.workspace { container-type: inline-size; }` (so `100cqi` in Read is the pane's width; Read's `.manuscript-read` is a direct child of `main.workspace`). Not spacing. Card/code: the card's Files line allows styles.css "only the `.eyebrow` use"; this is a second use, needed by the ruling.
- `src/organization/organization.css`: `.manuscript-read.is-page-view .reader-options { width: max-content; max-width: calc((100cqi + 100%) / 2 - var(--space-4)); }`. At 2560 x 1415 the row is ONE line (vertical centres equal) and the Font menu no longer covers a control.
- `src/app/ReadView.tsx`: `togglePaged` notes the last `read-<id>` anchor at or above the pane's top third, and a `useLayoutEffect` on `reader.paged` scrolls it back into view (now and on the next frame). The Page view checkbox calls `togglePaged`.
- `tests/rd-controls.spec.ts`: (b) and (c) restored as the card writes them; (d) restored with the section check; new: "the row wraps instead of running past the pane at 1240/862/850", "Space on the Page view checkbox toggles the view on Read and on Bibliography"; SHOTS loop (`RD-5 shots <size> <scheme>`: Read page/continuous/Font menu open, Bibliography page/continuous at every size; at 2560 also hover on Export, keyboard focus on Page view, Reduce Motion, Color palette).

Fail-first (repair; ruling's CSS and the ReadView toggle undone by hand, then restored from saved copies, checked with grep): log `node_modules/.cache/personal-word-beta/v7/RD-5-logs/repair-fail-first.log`:
```
  ✘ (b) ... vertical centres 143.5 x5, 180, 180 -- Received: 36.5 (Expected <= 2)
  ✘ (c) the Font menu covers Export plain text
  ✘ (d) continuous view keeps the section (Expected read-167a..., Received read-7f30...)
  ✓ Space on the Page view checkbox toggles the view on Read and on Bibliography
  4 failed, 1 passed   (the 4th failure was a test bug: one test looping sizes, since split into one test per size)
```

Card E2E after the repair (log `RD-5-logs/repair-e2e.log`, output `v7/RD-5`): failing so far --
1. (b) passes the one-line check but `.manuscript-read`'s `scrollWidth - clientWidth` is 133 at 2560 and 45 at 1240: a child that runs past a scroll container's content box into its inline-end padding adds that padding to the scrollable overflow in Chromium, so the row past the page column makes Read scroll sideways. NEXT: decide the fix. Options: (a) `overflow-x: hidden` (or clip) on `.manuscript-read.is-page-view` -- a width/overflow rule the ruling allows; check nothing else in Read needs sideways scroll (the sheet scales down with `zoom` when narrow, PagedSheet `fit`), and that focusing Export does not shift the pane; (b) subtract the row's own padding in the max-width (`- 2 * var(--edge)` with content-box) -- does not remove the padding-overflow effect on its own. Recommended (a) + keep the max-width.
2. (d): Playwright's `uncheck()` scrolls the checkbox (at the top of the scroller) into view before clicking, so the section under the top third at the moment of the toggle is the first one, not "Middle". This is also what a person does (the row scrolls away with the text). NEXT: in the test, toggle with `box.evaluate((el) => (el as HTMLInputElement).click())` (no scroll) OR assert the section at the moment of the toggle is kept; write the choice in the notes. The product code returns the section it noted (unverified in a browser).
3. 862 x 682 and 850 x 600 (wrap test and shots): `create()`/`openRead()` time out waiting for the "Read manuscript" button -- at those sizes the sidebar is tucked. NEXT: click "Show sidebar" first when "Read manuscript" is not visible (see tests/rd-read-paper.spec.ts or tests/fb-paged-read.spec.ts for how they open Read at narrow sizes), and the same before `openBibliography`.
4. `popover-bounds.spec.ts:167` fails -- known, not this card's (T1034 / WS-22 fixture).
Not yet done: per-file counts against BASELINE, review item 5 (before/after of `.row`'s min-height/padding: before = `docs/agent-work/2026-12-13-0.7.0/baseline/scenes/cs6-read-title-page-1240x840-light.png` -- controls start 16 px left of the sheet, three lines; after = `v7/RD-5/rd-controls-RD-5-shots-1240-x-840-light/rd5-1240x840-light-read-page.png` -- starts at the sheet's edge, two lines (Export wraps), row height looks the same: 32 px `--row-height` min vs ~32 px controls), the picture list with answers, Document lines unchanged, and "For the owner": the row runs past the page column at wide windows (coordinator ruling, owner may reverse).
TSC, BUDGET (3 passed), GUARDS (33 passed), RATCHET/designTokens/motion (31 passed) all pass on the repaired tree.

## Repair finished by w1d-opus-q (2026-12-15) -- CLAIMED, not verified
Picked up from w1d-opus-o's hand-off. What this session changed:
1. Sideways scroll: `src/organization/organization.css` adds `.manuscript-read.is-page-view { overflow-x: hidden; }` (overflow rule only, as the ruling allows). Nothing a writer needs is clipped: PagedSheet scales the sheets down to the pane (CSS zoom, `fit`), so no sheet is wider than the pane, and the row ends 16 px inside the pane (test "the row ends inside the pane", and the pictures). Note: `scrollWidth - clientWidth` still reads 133 at 2560 (an `overflow: hidden` box keeps its overflow measured), so the tests now check behaviour instead: a sideways trackpad swipe (`mouse.wheel(400, 0)`) over Read moves it 0 px.
2. (d) test: the toggle is now a dispatched click on the checkbox (`el.click()`), so the section in view at the toggle is "Middle", not the first section (Playwright's `uncheck()` scrolls the row into view first). Same section alone proved nothing: with the scroll-return disabled (d) still passed, because the two layouts happened to line up. So (d) also checks the section's anchor is back at the pane's top (within 2 px) after off and after on.
3. 862 x 682 and 850 x 600: `openRead`/`openBibliography` now go through `showTuckedSidebar(page)` (tests/helpers/settings.ts), then put the overlay sidebar away (mouse to the right edge, Escape) and blur the edge button so its focus ring is not in the pictures.
4. SHOTS taken (list below).

Fail-first for this session's changes (log `node_modules/.cache/personal-word-beta/v7/RD-5-logs/q-failfirst-2.log`; `overflow-x: auto` in place of hidden and `if (!id || "FAILFIRST") return;` in ReadView's layout effect, both edited back by hand after, `grep -rn FAILFIRST src tests` empty):
```
  ✘  1 (b) ... at 2560 x 1415                      Error: a sideways swipe moves Read  Expected: 0  Received: 133
  ✘  2 the row wraps instead of running past the pane at 1240 x 840   Error: a sideways swipe moves Read at 1240  Expected: 0  Received: 45
  ✓  3 ... 862 x 682   ✓  4 ... 850 x 600   (the row fits there: nothing to fail)
  ✘  5 (d) ...                                     Error: continuous view puts the section at the top  Expected: <= 2  Received: 782
  3 failed, 2 passed
```
An earlier run (log `q-failfirst-d.log`) with only the scroll-return disabled and the old section-only (d) check showed (d) passing, which is why (d) now checks the position too.

rd-controls alone after the repair (log `RD-5-logs/q-rd-controls.log`): 17 passed (1.1m), 0 skipped.

New or changed cases in tests/rd-controls.spec.ts (17 in all): the left-edge case at 2560 and 1240 (2); (b); "the row wraps instead of running past the pane" at 1240, 862, 850 (3); (c); (d); "Space on the Page view checkbox toggles the view on Read and on Bibliography"; "RD-5 shots <size> <scheme>" at four sizes, light and dark (8).

Final count of that run (repair-e2e.log): 76 passed, 10 failed, 6 skipped (11.7m); slot 2 released 18:44:10. The 10 failures: popover-bounds:167 (T1034's), and nine in rd-controls: (b), the three wrap cases, (d), and the 862 and 850 shot cases in light and dark.
(That line was added to the notes after w1d-opus-q's section was written; it is the old run before this session's fixes.)

### Checks after the repair (w1d-opus-q)
1. TSC `npx tsc -b`: no output, exit 0. Test typecheck (brief's command) on `tests/rd-controls.spec.ts`: no output, exit 0.
2. BUDGET + GUARDS `npm test -- src/layoutPrimitives.test.ts src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: `Test Files 4 passed (4)  Tests 36 passed (36)`. No layoutBudget number touched.
3. E2E, the card's seven files plus `tests/ws-work-column.spec.ts` (WS-2's spec, to show `container-type` on `.workspace` breaks nothing), one run, log `node_modules/.cache/personal-word-beta/v7/RD-5-logs/q-card-e2e.log`, output `v7/RD-5`:
```
Running 104 tests using 3 workers
  ✘   42 tests/popover-bounds.spec.ts:167:1 › toolbar popovers keep their recorded untouched-tree placement (6.4s)
  1 failed
  6 skipped
  97 passed (2.7m)
```
Per file (passed / failed / skipped; BASELINE in brackets):
- rd-controls 17 / 0 / 0 (new spec; 17 cases listed above)
- fb-paged-read 2 / 0 / 0 [2/0/0]
- my-read-contents 4 / 0 / 0 [4/0/0]
- ap-references 4 / 0 / 0 [4/0/0]
- popover-bounds 7 / 1 / 0 [8/0/0] -- the one failure is :167, stale fixture for Page setup and Prose check, card T1034 (WS-22), not this card's
- hover-emphasis 4 / 0 / 0 [4/0/0]
- layout-invariants 47 / 0 / 6 [39/0/6; other cards have added cases since] -- the six skipped are BASELINE's six T8 screenshot titles (comments, fragments, revision and read; light and dark), now at lines 924/929/936. :239 passed in this run.
- ws-work-column 12 / 0 / 0 (extra)

### SHOTS (Decision 8) -- output `node_modules/.cache/personal-word-beta/v7/RD-5/rd-controls-RD-5-shots-<w>-x-<h>-<scheme>/rd5-<w>x<h>-<scheme>-<name>.png`
Question for each: "Does each controls row start at the page's left edge, with the page's broad side margins kept?" Starting state: a new project with three long sections and twelve sources (the spec's `seed`), opened in Read from the sidebar.
Every size (2560 x 1415, 1240 x 840, 862 x 682, 850 x 600), light and dark: `read-page`, `read-page-font-menu` (Font menu open), `read-continuous`, `bibliography-page`, `bibliography-continuous`. At 2560 only, light and dark: `read-page-hover-export`, `read-page-focus-page-view` (keyboard focus), `read-page-reduce-motion`, `read-page-color`, `bibliography-page-color` (Color palette). 52 pictures.
Answers (looked at by me: 2560 light read-page, 2560 dark bibliography-page-color, 1240 dark read-page-font-menu, 862 light read-page, 850 light bibliography-page; the rest follow the same layout and the passing left-edge tests, not looked at one by one):
- Read, Page view: yes. At 2560 the row is one line from the sheet's left edge and runs about 130 px past the page column's right edge (ruling); at 1240, 862 and 850 it wraps to two lines and stays inside the pane. The sheet's side margins are unchanged.
- Read, Font menu open: the menu drops below Font and covers no other control (test (c) at 2560; seen at 1240 where it covers part of the second row's empty space only).
- Bibliography, Page view: yes for the row's box (test within 1 px). The first control is the order menu, whose words sit about 8 px in from the sheet's edge -- the menu button's own inner padding, not the row's. Left as it is (no spacing change allowed); see For the owner.
- Continuous views: the row sits at the reading column's left edge (no sheet).

### Review item 5 (.row's min-height and padding)
Before: `docs/agent-work/2026-12-13-0.7.0/baseline/scenes/cs6-read-title-page-1240x840-light.png` (controls 16 px left of the sheet, three lines). After: `v7/RD-5/rd-controls-RD-5-shots-1240-x-840-light/rd5-1240x840-light-read-page.png` (at the sheet's edge, two lines). `.row`'s `min-height: var(--row-height)` (32 px) equals the height the controls already had (the Size and Line spacing fields are 32 px), so it does not change the row's look; its padding is none that shows (the row starts at the sheet's edge, test within 1 px).

### Mac-only check
In the Mac app, at the owner's usual 2560 x 1440 window: Read in Page view shows one controls row starting at the sheet's left edge, running past the page's right edge; a two-finger sideways swipe does not move Read; Page view off and on from the middle of the manuscript keeps the same section at the top; Space on Page view (Read and Bibliography) toggles it. WebKit may measure `100cqi` and `max-content` differently from Chromium.

### For the owner
- Coordinator ruling #5169 (owner may reverse): at wide windows Read's controls row is ONE line that may run past the page column's right edge (about 130 px at 2560); it wraps only when the window is too narrow.
- To make that work, `.workspace` got `container-type: inline-size` in `src/styles.css` (accepted by the coordinator as needed for the ruling; the card's Files line allowed styles.css only for the `.eyebrow` use). WS-2's `ws-work-column` (12 passed) and `layout-invariants` (47 passed) show nothing else moved.
- Read in Page view now has `overflow-x: hidden`, so it never scrolls sideways.
- Bibliography's first control (the order menu) has its words about 8 px in from the sheet's edge because of the menu button's own padding.
- Page view's scroll-return works when Page view is toggled where it stands (a dispatched click, a future menu command or shortcut); a person who scrolls up to the row to click it is, by then, at the first section, which is what they get back.
