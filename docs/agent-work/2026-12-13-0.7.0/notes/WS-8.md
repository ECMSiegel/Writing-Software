# WS-8 -- A wrapped footer cut by the window's edge (investigate)

Task: T990 | Worker: w1d-opus-u | State: CLAIMED. **Not reproduced in Chromium.** No product file changed (Decision 6, card step 2).

## What changed
- `tests/ws-footer-wrap.spec.ts` (new) is the only file this card changes. `src/components/pane-footer.css`, `src/styles.css`, `src/editor/editor.css` and `src/components/split.css` are untouched; they are registered on T990 only because the card lists them.
- The spec has 5 new cases:
  - `one pane at 850 x 600, sidebar brought back by hand, Research dragged to 390: the wrapped footer is whole (Page view)` and the same title ending `(Continuous view)`.
    - Set-up: the project is created at 850 x 600 and 107 words are typed.
    - The footer is made long from Settings: Goals daily 10 and total 500; Writing > Footer has Writing goal, Character count, Reading time and Words this session ticked.
    - Research is opened from its sidebar heading. The fit tucks the sidebar and narrows Research to 260.
    - The sidebar is brought back by hand: Pin sidebar in the shown sidebar calls `bringBack`, so the sidebar docks at 270.
    - Research's resizer is dragged to 390. That is the 0.6.0 picture's layout, with a pane about 187 px wide.
  - `three panes at 1240 x 840 with goals on: every wrapped footer is whole (Page view)` and the same title ending `(Continuous view)`.
    - Three writing panes are opened at 1800 x 900: a third pane is refused below about 1,800 px with the sidebar docked (`tests/my-third-pane.spec.ts`).
    - Goals and every footer item are turned on as above.
    - The window then narrows to 1240 x 840.
  - `WS-8 shots: the wrapped footer at 862 x 682 and 850 x 600, light and dark`.
- What each case asserts:
  - At least one footer really wrapped onto two or more lines, so the scene is real.
  - Each footer's bottom edge is at or above the window's bottom.
  - Every footer item's box lies inside the window.
  - `elementFromPoint` at each item's middle hits that item. An ancestor's clip, such as `.app`/`.app-shell` `overflow: clip` or a `min-height` pushing the footer down, would fail this check.
  - Each case logs every footer's boxes.

## Fail-first (the untouched tree): passes, so not reproduced
`node_modules/.cache/personal-word-beta/v7/WS-8-logs/failfirst2.log`. The first run, `failfirst.log`, timed out for a fault in my own test: the overlay sidebar covered the top bar's Toggle sidebar button. The test was changed to use Pin sidebar before this run.
```
850x600 one pane Page view: {"window":{"width":850,"height":600},"footers":[{"bottom":600,"height":131,"lines":6,"items":[{"text":"Section page 1 of 1","left":294,"top":470,"right":404.9,"bottom":485,"painted":true},{"text":"107 of 10 today107 of 500","left":294,"top":493,"right":357.6,"bottom":508,"painted":true},{"text":"107 words","left":372.7,"top":516,"right":433,"bottom":531,"painted":true},{"text":"745 characters","left":294,"top":539,"right":380.3,"bottom":554,"painted":true},{"text":"1 min read","left":294,"top":562,"right":354,"bottom":577,"painted":true},{"text":"107 this session","left":294,"top":585,"right":386.8,"bottom":600,"painted":true}]}]}
  ✓  1 tests/ws-footer-wrap.spec.ts:110:3 › one pane at 850 x 600, sidebar brought back by hand, Research dragged to 390: the wrapped footer is whole (Page view) (3.1s)
1240x840 three panes Page view: {"window":{"width":1240,"height":840},"footers":[{"bottom":840,"height":62,"lines":3, ...},{"bottom":840,"height":39,"lines":2, ...},{"bottom":840,"height":39,"lines":2, ...}]}
  ✓  2 tests/ws-footer-wrap.spec.ts:137:3 › three panes at 1240 x 840 with goals on: every wrapped footer is whole (Page view) (3.2s)
850x600 one pane Continuous view: {"window":{"width":850,"height":600},"footers":[{"bottom":600,"height":108,"lines":5, ...}]}
  ✓  3 tests/ws-footer-wrap.spec.ts:110:3 › one pane at 850 x 600, sidebar brought back by hand, Research dragged to 390: the wrapped footer is whole (Continuous view) (2.9s)
  ✓  4 tests/ws-footer-wrap.spec.ts:137:3 › three panes at 1240 x 840 with goals on: every wrapped footer is whole (Continuous view) (3.2s)
  ✓  5 tests/ws-footer-wrap.spec.ts:160:1 › WS-8 shots: the wrapped footer at 862 x 682 and 850 x 600, light and dark (5.4s)

  5 passed (20.1s)
```
What the numbers show:
- In Chromium a footer wrapped to six lines (131 px) still ends exactly at the window's bottom (600). Its last item, "107 this session", spans 585 to 600 and is painted.
- The footer grows (`flex-wrap`, `height: auto` in `pane-footer.css`), and the page above it gives up the room. So none of the card's suspects cuts it in the browser: not a `min-height` in `.writer`/`.split-pane`, not `.app`/`.app-shell`'s `overflow: clip`, and not `100vh`.
- Cause of the 0.6.0 Mac picture (`research--panel--pinned-narrow--light.png`): **unknown**. It differs from this run in two ways:
  - It is the native WKWebView. There `100vh` of `.app`/`.app-shell` could exceed the web view's visible height; that is inferred, not measured.
  - It predates WS-1. Today the same layout needs Pin sidebar by hand, because the fit would otherwise tuck the sidebar.
- The Mac-only check below stands in.

## Checks (Decision 18; `plancheck.py --checks WS-8`)
1. BUDGET, `npm test -- src/layoutPrimitives.test.ts`:
```
 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  22:55:32
   Duration  419ms (transform 51ms, setup 0ms, import 77ms, tests 52ms, environment 0ms)
```
2. E2E, the exact command, output `v7/WS-8`. Log: `node_modules/.cache/personal-word-beta/v7/WS-8-logs/accept.log`:
```
Running 40 tests using 3 workers
  ...
  40 passed (1.5m)
test-slot: 22:57:24 slot 2 released (WS-8) status=0
```
Per file:
- ws-footer-wrap: 5 passed (new spec, 5 new cases, titles above).
- my-footer-order: 4 passed (BASELINE 4/0/0).
- split-view: 31 passed, 0 skipped. That is more than BASELINE's 27/0/0 because KB-13 added picture cases and others added cases since the baseline.
- No case was skipped.
3. Test-file tsc (brief rule), `npx tsc --noEmit --skipLibCheck ... tests/ws-footer-wrap.spec.ts`:
```
exit 0
```
`npx tsc -b` is not needed: no file under `src/` changed.

## Pictures (SHOTS)
Folder: `node_modules/.cache/personal-word-beta/v7/WS-8/ws-footer-wrap-WS-8-shots--*/`.
- Files: `ws8-footer-862x682-light.png`, `ws8-footer-862x682-dark.png`, `ws8-footer-850x600-light.png`, `ws8-footer-850x600-dark.png`.
- Start: one pane, 107 words, Page view, and goals plus every footer item on. Research is open, the sidebar was brought back by hand with Pin sidebar, and Research was dragged to 390.
- Action: none further.
- Question: is the footer's last line whole above the window's bottom edge?
- Looked at the copies from the identical failfirst2 run:
  - `850x600-light`: six lines, ending with "107 this session". The last line is whole, sitting just above the window's bottom edge.
  - `862x682-dark`: five lines ("107 of 500" and "107 words" share a line). The last line is whole.

## Mac-only check
- In the built app at 850 x 600: open Research, bring the sidebar back with Pin sidebar, and drag Research to 390. Turn on goals and the extra footer items. The footer's last line must be whole above the window's bottom edge.
- This is the 0.6.0 defect. It was not reproduced in Chromium, so it stays a hand-test line.

## For the owner / coordinator
- No product change was made. `src/styles.css` and `src/editor/editor.css` are registered on T990 but untouched: please drop them (and `pane-footer.css`, `split.css`) from T990. w1d-opus-v (HS-6) and w1d-sonnet-r (RD-7) are waiting on `styles.css`.
- Seen, not a defect: below 999 px the footer shows only the total goal ("107 of 500"). The daily goal is hidden on purpose by the `@media (max-width: 999px)` rule on `.writing-goals` in `styles.css`.

## Document lines
- none (no behaviour changed).
