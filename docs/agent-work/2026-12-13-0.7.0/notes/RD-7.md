# RD-7 notes (w1d-sonnet-q) -- CLAIMED

## What changed
- `src/App.tsx` (mount only): `<ReadSectionNav ... activeId={readActiveId} />`.
- `src/app/ReadSectionNav.tsx`: `activeId?`; `aria-current="location"` on that section's button only.
- `src/styles.css`: `.proximity-nav button[aria-current="location"] i { background: var(--accent) }` (no width/margin/transition).
- `src/components/paged-sheet.css`: the shared page-view `padding-inline` gains an end value that keeps `--rail-room` (plus `--space-4`) free; `.manuscript-read.is-page-view { --rail-room: 40px }` (8 + 28 + 4). Bibliography's `--rail-room` is unset (0), so its padding is unchanged.
- Tests: `tests/scrollspy.spec.ts` RD-7 (a), (b) + 3 picture cases. `tests/appearance.spec.ts` unchanged, passes.

## Difference from the card (Decision 9)
Card step 4 asks for a separate Read-only `padding-inline` rule. Splitting it leaves the Bibliography-only rule without a document selector, which the layout budget counts (`paged-sheet.css: 1 spacing declarations, budget 0`; I may not raise it). So the one shared declaration stays and the rail room comes through a variable set only on Read: no declaration overrides another, budget stays 0. Observed the failing budget before changing it.

## Fail-first (`RD-7-logs/failfirst3.log`)
(a) fails: aria-current "" not "location". (b) fails: gap -8 px (needs >= 16).

## After
- E2E scrollspy, appearance, fb-paged-read, rd-controls, hover-emphasis: 73 passed, 0 skipped, 0 failed (`run3.log`; 70 before the picture cases, `run1.log`).
- `npx tsc -b` clean; test tsc (Decision 35) exit 0; `npm test` layoutPrimitives/nativeControls/testEvidence/productName/fileSize: 38 passed.

## Repair (w1d-sonnet-r): picture evidence only, no product code changed
Reviewer's four points:
1. Shots added to `tests/scrollspy.spec.ts` ("RD-7 shots: Read's rail at W x H, <variant>"), 4 sizes x 10 variants = 40 cases, each with rest, hover and keyboard focus pictures. Variants: plain-light, plain-dark, color-light, color-dark, reduce-motion, paper-light, sepia-light, night-dark, high-contrast-light, high-contrast-dark. Sizes 2560x1415, 1240x840, 862x682, 850x600. Start: seeded 4-section project (600 words each), Read opened, scrolled so "Gamma part" is at the one-third line (its rail line has aria-current). Actions: pointer away (rest); hover the Gamma line; keyboard focus (Shift+Tab, Tab) on it. Question: "Does the rail mark the section in view and stay clear of the page?"
2. Sidebar: the case flies the sidebar out only to click "Read manuscript", then blurs focus, moves the pointer off it and waits until no `.sidebar-shell.is-overlay.is-revealed` remains. At 862 and 850 the pictures show the page with no sidebar over it.
   Drawn width of the sheet (measured, in the log as RD7-SHEET): 2560x1415 816 of 816 (100%); 1240x840 816 of 816 (100%); 862x682 758 of 816 = 92.9% (pane 862); 850x600 746 of 816 = 91.4% (pane 850). The card's stop condition (under 50%) is NOT met.
3. Viewed by me (Read tool): 862 plain-light rest/hover/focus, 862 night-dark hover, 1240 high-contrast-dark hover, 1240 sepia-light focus, 2560 color-light rest. In each: yes, the rail marks the Gamma line in accent (blue; brown in Sepia; light blue in Night/High contrast dark) and its lines stay right of the page edge (862: page edge x=790, lines from x=836). Others of the 120 pictures were not opened one by one; their numbers are asserted in RD-7 (b).
4. Check lines are pasted below.

## Pictures
Folder `node_modules/.cache/personal-word-beta/v7/RD-7-r4/*RD-7-shots*/rd7-<W>x<H>-<variant>-{rest,hover,focus}.png` (first run, 3 sizes) and `.../v7/RD-7/` (final run, 4 sizes).

## For the owner (visible in the pictures, not this card's line)
- On hover or focus the rail's name labels (Opening ... Delta part) are drawn over the page's right edge at 862 x 682 (labels start about x=737, page edge x=790), and also at 1240 x 840 (labels start about x=1110, page edge x=1163). The lines themselves stay clear.
- In the keyboard-focus picture at 862 x 682 the focus ring on the Gamma row shows as two long horizontal bars (top and bottom) reaching left of the labels, not a closed box.

## Checks (last lines, real output)
- `npx tsc -b`: no output.
- `npm test -- src/layoutPrimitives.test.ts`: `Test Files  1 passed (1)` / `Tests  3 passed (3)`.
- `npm test -- src/fileSize.test.ts`: `Test Files  1 passed (1)` / `Tests  2 passed (2)`.
- Test tsc on tests/scrollspy.spec.ts (Decision 35): exit=0, no output.
- E2E (`RD-7-logs/run4.log`), scrollspy + appearance + fb-paged-read + rd-controls + hover-emphasis:
```
  ✓  110 tests/scrollspy.spec.ts:756:5 › RD-7 shots: Read's rail at 850 x 600, high-contrast-dark (4.6s)

  110 passed (5.6m)
test-slot: 23:12:39 slot 1 released (RD-7) status=0
```
No "skipped" line: 0 skipped. 110 = 73 before (with the 3 old picture cases) - 3 + 40 new picture cases.

## Document lines
design-system "Line rail": Read's own rail at the window's right edge marks the section in view with an accent line (14 px; 28 px on hover or focus) and keeps at least --space-4 from the page.

## Mac-only check
Not run on the app.
