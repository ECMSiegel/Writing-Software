# RS-1 -- Fixed header and one scrolling body, rail that does not drift (T955)
Worker: w1d-opus-s (Opus). State: CLAIMED (Chromium only; not seen in the Mac app).

## What changed
- `src/research/useResearchRail.ts` (new): `useResearchRail(body)` moved out of `ResearchPanel.tsx`. Only change, as step 4 says: the scroller is the element it is given (no `closest(".research-aside")`), there is no `top` offset, and the box height is `scroller.clientHeight`. It observes the body (scroll, resize, child mutations).
- `src/research/ResearchPanel.tsx`: new ref `body`. The fade effect calls `watchScrollFade(body.current)`. The rail block moved inside the section. Everything after `nav.research-tabs` (the tab bodies and the `p.research-help` foot) is wrapped in `div.research-stage.stack.gap-0`, which holds the rail block first, then `div.research-body.stack.gap-4.has-rail` (ref `body`). The section keeps `research-panel stack gap-4`, its `aria-label`, `ref={panel}` and its drop handlers, and drops `has-rail`. Two imports that became unused (`MouseEvent`, `prefersReducedMotion`) were removed, and `RailItem` is no longer imported there. The JSX inside the two new divs was not re-indented, to keep the diff small.
- `src/app/ResearchAside.tsx`: the aside gets the class `is-fixed-head`.
- `src/research/research.css`: the three rules from step 7. The declaration `padding: 0 0 var(--space-5)` moved from `.research-panel` to `.research-body`, so the count stays 53.
- `src/components/scrollspy.css`: `.research-panel.has-rail` became `.research-body.has-rail` (same three declarations). The comment on the rail rules was rewritten; the rules themselves are unchanged.
- `src/components/scroll-fade.css`: `.research-body` added to both quiet-scrolling selector lists. `.research-aside` stays there for the Fragment library.
- Specs: `tests/rs-fixed-header.spec.ts` (new). Scroll, fade and bar checks moved from `.research-aside` to `.research-body` in `tests/fp-research-rail.spec.ts` (3 lines; the 280 px width line still sets the aside), `tests/scroll-fade.spec.ts` (the two Research tests) and `tests/fp-quiet-scroll.spec.ts` (the bar check and `three("research", ...)`). In `tests/research.spec.ts`, "Review required details" now compares with `.research-body`'s content width (its width less its left and right padding). `tests/w9-research-panel.spec.ts` and `tests/popover-bounds.spec.ts` passed without changes, so they were not edited.

## Specs found
None beyond the card's list. I checked `tests/w07-baseline.spec.ts`: it scrolls every scroller inside `.research-panel`, so it reaches `.research-body`. No other spec scrolls or reads the fade or bar of `.research-aside` for the Research panel.

## New cases (tests/rs-fixed-header.spec.ts, 12)
1. the title, tabs and close button stay fixed while the Research body scrolls to the end
2. the rail box keeps its top and height while the body scrolls 29 px
3. the tab rule is as wide on Sources (with a rail) as on Notes
4. closing and reopening the panel shows the title; the body's scroll is kept only if it stayed mounted
5-12. pictures {2560x1415, 1240x840, 862x682, 850x600} {light, dark}: Fragment library, Sources at the end, Notes and PDFs. Each also checks that no direct child of the body is squeezed, and logs the focus-ring probe.

Reopen result, recorded as the card asks: `RS-1 reopen: remounted, scrollTop 0`. The panel unmounts on close, so the body opens at its top with the title in view. Nothing is saved (RS-D1).

## Fail-first (untouched product code; the spec's scroller temporarily `.research-aside`)
Log: `node_modules/.cache/personal-word-beta/v7/RS-1-logs/failfirst.log`
```
  ✘  1 tests/rs-fixed-header.spec.ts:68:1 › the title, tabs and close button stay fixed while the Research body scrolls to the end
  ✘  2 tests/rs-fixed-header.spec.ts:88:1 › the rail box keeps its top and height while the body scrolls 29 px
  ✘  3 tests/rs-fixed-header.spec.ts:105:1 › the tab rule is as wide on Sources (with a rail) as on Notes
  ✓  4 tests/rs-fixed-header.spec.ts:119:1 › closing and reopening the panel shows the title; ...
    1) Error: head control 0 moved  Expected: <= 1  Received: 1651
    2) Error: rail box top          Expected: <= 1  Received: 29
    3) expect(received).toBeLessThanOrEqual(expected)  Expected: <= 0.5  Received: 24
  3 failed, 1 passed
```
How the rail's drift is explained (a stop-and-ask item): in the old tree, the zero-height sticky `.research-rail` sat before the section, below the title header in the scrolling aside. It moved up with the first 29 px of scroll (the header scrolling away) before it stuck. The box top moved 29 px, so the height assertion was never reached. The height was `clientHeight - top` (the panel's offset), which also changes. Both come from the old `top` offset and the old placement. Case 4 passes on the old tree too: the panel remounts there as well.

## Checks (Decision 18; commands from `plancheck.py --checks RS-1`)
1. TSC `npx tsc -b`: no output, exit 0.
2. BUDGET `npm test -- src/layoutPrimitives.test.ts`: `Test Files 1 passed (1)`, `Tests 3 passed (3)`. `research.css` 53, `scrollspy.css` 3, `scroll-fade.css` 0, all unchanged. (`src/layoutBudget.json` shows as modified in git; that edit is not mine.)
3. GUARDS `npm test -- src/nativeControls.test.ts src/testEvidence.test.ts src/productName.test.ts`: `Test Files 3 passed (3)`, `Tests 33 passed (33)`.
4. RATCHET (run because a file was added) `npm test -- src/fileSize.test.ts`: `Test Files 1 passed (1)`, `Tests 2 passed (2)`.
5. E2E, the card's 13 specs, slot 2. Log: `node_modules/.cache/personal-word-beta/v7/RS-1-logs/e2e-1.log`, output `node_modules/.cache/personal-word-beta/v7/RS-1`:
```
  6 skipped
  180 passed (3.5m)
test-slot: 20:04:51 slot 2 released (RS-1) status=0
```
   The 6 skipped are the `tests/layout-invariants.spec.ts` "T8 screenshots" cases, the 6 `BASELINE.md` lists for that file. Nothing failed. The 12 new rs-fixed-header cases all ran and passed.
6. Spec type-check (the brief's `npx tsc --noEmit ... ` line) on `tests/rs-fixed-header.spec.ts tests/fp-research-rail.spec.ts tests/scroll-fade.spec.ts tests/fp-quiet-scroll.spec.ts tests/research.spec.ts`: no output, exit 0.

## Pictures (SHOTS)
Folder `node_modules/.cache/personal-word-beta/v7/RS-1/rs-fixed-header-pictures-*/`. Taken at 2560 x 1415 first, then 1240 x 840, 862 x 682 and 850 x 600, light and dark. Each test opens a new project: Fragments, then Research, adds one source by hand with a PDF, and imports 30 more.
- `fragments-<size>-<scheme>.png`: the Fragment library just opened. Q: does it look as before (whole aside scrolls, no fixed head)? Yes: same header, search and list.
- `sources-top-focus-<size>-<scheme>.png`: Sources at scroll 0, the first source row focused by keyboard. Q: is the focus ring whole? No, the left edge is cut (see "For the owner").
- `sources-end-<size>-<scheme>.png`: Sources scrolled to the end. Q: are the title, tabs and close button still in view, with the rail beside the body? Yes (looked at 2560 light: top fade on the body, rail at the right, foot paragraph at the bottom).
- `notes-<size>-<scheme>.png`, `pdfs-<size>-<scheme>.png`. Q: is the tab rule as wide as on Sources? Yes, the tabs sit outside the body.
Not taken: hover pictures, Plain/Color variants, Futura.

## For the owner / coordinator
- **Focus ring cut by 2 px on the left (stop-and-ask, asked as message #5244).** `.research-body` is now the scroller, and it has no left inset. A keyboard focus ring (`outline: 1px`, `outline-offset: 1px`) on a control at the body's left edge, such as a source row or the DOI field, loses its left 2 px. Measured `ringLeftRoom: -2` at all four sizes, light and dark. Seen in `sources-top-focus-850x600-dark.png`. The first control at scroll 0 is cut the same way at the top. Fixing it needs a spacing declaration, which the card forbids. Options: (a) ship as the card says [taken, as the best reading while the owner is away]; (b) a 2 px inset on `.research-body` and a -2 px margin (one new counted declaration, budget +1); (c) `outline-offset: -1px` for controls in `.research-body` (no spacing, but a different focus look there).
- Not a stop-and-ask, but noted: at 850 x 600 the tab label "From this folder" wraps to two lines. That was so before RS-1 and is RS-3's subject (`.research-tabs` without wrap at narrow widths).
- The rail hook observes the body's size, scroll and child list. Content that grows without a child-list change and without resizing the body is not re-measured until the next scroll. The old hook also observed the panel's own size. Nothing in the specs depends on it.
- Other stop-and-ask items checked: the rail box overlays the body's gutter with no new declaration (pictures). Dropdowns in the panel are not clipped: `tests/popover-bounds.spec.ts` (9 cases) and the `tests/scroll-fade.spec.ts` Source type menu pass unchanged. The Fragment library is unchanged (pictures, and it keeps `.research-aside` without `is-fixed-head`). `.research-panel` rules still reach the tabs: `tests/layout-invariants.spec.ts` and `tests/research.spec.ts` pass.

## Mac-only check
- In the Mac app, open Research with 30 or more sources and scroll the panel. The title, the tabs and the close button stay put, with no scroll bar. Only the list scrolls, and it fades at the cut edge. The rail lines at the right do not move while scrolling. (WebKit was not run for this card.)
- Tab to a source row in the Research panel and look at its focus ring. In Chromium its left edge is cut by 2 px.

## Document lines
- "Quiet scrolling": The Research panel's title, tabs and close button stay fixed. The panel's body (`.research-body`) scrolls and fades, and the rail beside it no longer moves with the scroll.
