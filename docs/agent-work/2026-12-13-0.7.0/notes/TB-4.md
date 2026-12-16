# TB-4 -- Bold, italic and underline fold last (T928, w1-sonnet-d)
State: CLAIMED (Chromium only).

## What changed
- `src/toolbar/groups/marks.tsx`: `overflowRank: 9` -> `14` (above zoom's 13). Nothing else in the group changed.
- `src/toolbar/registry.test.ts`: `"marks"` moved to the end of `WAS_OVERFLOW_ORDER`; test name and comment now say B, I, U and strikethrough fold last (owner default D9).
- Created `tests/tb-fold-order.spec.ts` (4 cases).

## Specs found (Decision 3; registered on T928 before editing)
- `tests/editor-toolbar.spec.ts` ("More lists labelled rows with shortcut hints..." and "a Bold row in More toggles bold"): both were at 850 x 600, where Bold was in More; now at 850 the bar is wide enough for the marks. Width changed to 520 x 600 (bar 250 px) where Bold is in More.
- `tests/my-toolbar.spec.ts` ("the More menu closes after a row action", Bold row in More at 900): width changed to 520.
- `tests/split-view.spec.ts` ("split view: the shared bar's menus open in place and act on the focused pane", 980 px): needed Bold in More AND the font control on the bar; with the new order a width that folds the marks also folds the font. Not a width-only change: the case now uses the Bullet list row (lists fold at 980, rank 7) instead of Bold (`ul li` on the focused pane, none in the other pane); comment rewritten. Tell the coordinator (the card says stop and ask if a spec outside the three needs more than a width change; the default, keeping the intent of the case, was taken).
- Measured where the marks fold (probe, 7 widths, removed): window 520 -> bar 250 px, Bold in More; 600 -> bar 330 px, Bold on the bar. Below about 560 px of window. At 850 and 980 everything of the marks group stays on the bar.

## Fail-first (untouched tree, `v7/TB-4-logs/failfirst.log`)
```
tests/tb-fold-order.spec.ts: TB-4 Bold is on the bar, not in More, at 862 x 682 (light) and (dark)
  Error: /^Bold/ expect(locator).toBeVisible() failed ... Error: element(s) not found
  2 failed, 1 passed (the 2560 case)
```

## Checks
- TSC `npx tsc -b`: exit 0, no output.
- UNIT `npm test -- src/toolbar/registry.test.ts src/toolbar/order.test.ts`: `Test Files 2 passed (2) / Tests 7 passed (7)`.
- E2E (`v7/TB-4-logs/e2e2.log`; tests/tb-fold-order.spec.ts tests/editor-toolbar.spec.ts tests/my-toolbar.spec.ts tests/split-view.spec.ts tests/my-toolbar-more.spec.ts): `Running 60 tests using 3 workers` ... `60 passed (2.0m)`, 0 skipped. BASELINE 17 + 4 + 27 + 8 = 56 (editor-toolbar 17, my-toolbar 4, split-view 27, my-toolbar-more 8), plus 4 new = 60. First run (before the spec edits) had 4 failures, the 4 above; all fixed.
- Test files tsc (strict): no error on my lines. Existing errors on the base tree remain in `tests/editor-toolbar.spec.ts` (page: any), `tests/my-toolbar.spec.ts(42)`, `tests/split-view.spec.ts(812)`, `tests/layout-helpers.ts`; none is mine. My new spec is clean.
- Test titles added: "TB-4: Bold is on the bar, not in More, at 862 x 682 (light)", "(dark)", "TB-4: at 2560 x 1415 nothing folds and the marks are on the bar", "TB-4: at 520 x 800 Bold has folded into More, at 600 x 800 it is still on the bar".

## Pictures (`node_modules/.cache/personal-word-beta/v7/TB-4/tb-fold-order-*/`)
`fold-order-2560.png` (2560 x 1415, one picture: does nothing fold?), `fold-order-862-light.png` and `-dark.png` (862 x 682, Plain palette: is Bold, Italic, Underline, Strikethrough on the bar with More showing?). Color palette not taken.

## Card / code differences
- Card says 862 x 682 "nothing folds at 2560 (one picture)": true. None else. The card's claim that "Bold is in More at 862" was true before the change (fail-first confirms).

## Mac-only check
- On the Mac at 862 x 682 with the sidebar open: Bold, Italic, Underline and Strikethrough stay on the bar; More holds Headings, colour, alignment, Page view and the older groups.

## Document lines (for FIN-1)
- design-system line 50 "Toolbar fold order": "Headings, Text colour and highlight, Alignment, Page view, then the older groups as before, and Zoom, Paragraph style, Font and Size before Bold, Italic, Underline and Strikethrough, which fold last; the History group and the Comment pair never fold".
- design-system "Toolbar" `OVERFLOW_ORDER` sentence: replace with the real list: `outline`, `colour`, `align`, `view`, `aids`, `setup`, `spacing`, `indent`, `insert`, `lists`, `link`, `size`, `font`, `paragraph`, `zoom`, `marks`.
- Delete the sentence "the marks group only reaches More below about 1040 px" (it now reaches More below about 560 px of window).
