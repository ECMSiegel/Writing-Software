# RP-6 notes (T625, wk-RP-5)
CLAIMED, not VERIFIED. Chromium only; not seen in the Mac app's WebKit.

## What changed
In a split quote the bar (the quote's 2 px left border) no longer runs through the grey page gap: it stops with the page and starts again on the next page's text.
- `src/editor/pageUnits.ts` (not on the card; `files add` granted): `api.descend` takes an optional last argument, a per-unit hook (`LeafHook`) called for every unit beneath the node, returning fields to put on it; `bar` lists are added to the ones the outer hooks gave (outermost first). About 15 lines, additive: no collector that does not pass a hook changes. Needed because `descend` dropped `extra` and `left` differs per unit.
- `src/editor/pageUnitsQuote.ts`: `collectQuote` (bar on) descends with a hook that gives each unit `bar: [{ left, width }]`: `left = (quote rect left - unit rect left) / scale`, `width` = the quote's `borderLeftWidth`; every unit under a quote carries one entry per quote ancestor. `quoteSwitch.bar = true`.
- `src/editor/pageSpacers.ts`: `buildSpacers` draws up to three `div.page-bar-cover` (position absolute, `pointer-events: none`) per quote around the spacer: sheet colour `var(--page)` from the spacer's top to `data-split`, desk colour `var(--desk)` over the gap, sheet colour to the spacer's bottom. The gap is `var(--page-gap)` resolved by CSS (no value read in JS, no CSS file edited). Which quotes get covers is decided here: the first k bar entries, k = number of `blockquote` ancestors of `doc.resolve(b.pos)`: no covers when the break sits before the quote (the quote moves whole), all of them for a break inside its first paragraph. The widget key now includes the bar values (rounded) so a changed offset rebuilds the element.
- Tests: `tests/rp-quotes.spec.ts` (7 new cases (a) to (h) in a second describe, the RP-5 repaired cases untouched), `src/editor/pageSpacers.test.ts` (+5), `src/editor/pageUnitsQuote.test.ts` (+2), `src/editor/pageUnits.test.ts` (+1 hook test; `beforeEach`/`afterEach` also switch `quoteSwitch.bar`).

## Card vs code
- Card: bar rides in `Boundary.bar` and `pageUnits.ts` is not held. Code: `descend` did not pass `extra` to the units beneath, so `pageUnits.ts` needed the hook (granted, see above). RP-14 holds that file later and should re-read it.
- Card (d) "covers the quote's bar and nothing for the list": the list has no bar entry at all; asserted by "no cover inside a `ul`/`li` spacer".
- The rest as the card says.

## Fail-first
- Spec on a tree with `quoteSwitch.bar = false` (`v6/RP-6-logs/failfirst.log`): `4 failed | 3 passed`: (a), (d), (e), (g) fail at `Expected: 3 Received: 0` (no cover elements); (c), (f), (h) pass by design (guards / shots). The pixel comparison is behind that first expect; the RP-5 shot of the same quote (bar through the gap) is what it would flag.
- Unit: the five new `pageSpacers.test.ts` tests fail without covers (`children` length 0); `pageUnitsQuote.test.ts` hook test needs the hook (new code).

## Checks (final tree)
- TSC `npx tsc -b`: no output.
- UNIT/PAGEUNIT/BUDGET/GUARDS: 13 files (pageSpacers, pageUnitsQuote, pageUnits, pageUnitsList, pageUnitsCode, pagination, staticPagination, pageBreakKeys, footnoteLayout, layoutPrimitives, nativeControls, testEvidence, productName): 121 passed.
- E2E `tests/rp-quotes.spec.ts` 14/14 (`v6/RP-6-logs/run1.log`): pixels of the bar's column over the spacer equal a clear column of the same spacer (sheet over the margins, desk over the gap), rows within 3 px of a band edge skipped, in light and dark and in the Plain and Color palettes; the bar is visible just above and just below the spacer; no cover when there is no break; quote in a list item; inline break in a quote paragraph; covers not in the document or the clipboard. Wider run (rp-quotes, rp-lists, rp-code, rp-units, performance, pages, pages-zoom, pages-gap, fb-paged-read, hs8): 69 passed, 0 failed, 0 skipped, load about 3 (`v6/RP-6-logs/final.log`).
- (g) record only: a quote holding a paragraph then a list: the break fell between list items (`blockquote ul > .page-spacer`): 3 covers, 0 rows where the bar shows. The spacer's own left equals the item's left there, so the unit-relative offset is right. The advisor's other case (break in the quote itself, just before an indented list) did not come up in the scan; not measured.

## Screenshots (light and dark, zoom 100 and 150)
`node_modules/.cache/personal-word-beta/v6/RP-6-shots/`: `rp6-quote-bar-light-100.png`, `rp6-quote-bar-dark-100.png`, `rp6-quote-bar-light-150.png`, `rp6-quote-bar-dark-150.png` (Q1 to Q3 with the bar on page 1, the bar stops with the text, a bar-free gap, Q4 with its bar on page 2).

## Mac-only check (for the hand-test sheet)
- A quote that continues on the next page: the bar ends at the page's text end (nothing in the page's bottom margin, nothing in the grey gap) and starts again at the first line on the next page; also when one quote paragraph is cut between lines; a quote in a bullet item and a quote in a quote. Light and dark, Plain and Color, zoom 100 and 150.
- CLAIMED in Chromium only: under WebKit zoom rects are read in other units, so the cover offset (`left`) must be checked at zoom other than 100 %.

## Document lines
- `docs/limitations.md` (FIN): drop "The quote bar crosses the page gap" (RP-5's line) if it was added.
- `docs/architecture.md` (FIN): "`pageSpacers.ts`: a spacer inside a block quote carries `div.page-bar-cover` bands (sheet, desk, sheet) over the quote bar's column; offsets are measured by `collectQuote` and carried in `Boundary.bar`. `api.descend` accepts a per-unit hook."
- Chicago output lines: none.

## Repair (opus-repair-b3, after rev-e1-b3's rejection) -- CLAIMED
1. **Cover offset for a spacer before a block.** A block spacer is drawn just before the element that starts at the unit's position, inside that element's parent, so its left edge is that parent's content box, not the unit's left edge. Now each bar entry carries both offsets:
   - `left`: the quote's left edge relative to the unit's left edge (as before; used for a spacer inside the unit's paragraph, `span[data-inline]`);
   - `blockLeft` (new, optional): the quote's left edge relative to the content box (rect left + computed left border + left padding) of the parent of that starting element; used for a block spacer.
   `buildSpacers` picks `b.inline ? left : blockLeft ?? left`; the widget key carries both. Cases fixed: (i) a quote holding a paragraph then a list, broken just before the list (the unit sits the `ul`'s 40 px padding further right than the spacer); (ii) a quote paragraph with `indentLeft` after a block break (off by the indent).
   - `src/editor/pageUnits.ts`: `LeafHook` now gets a second argument, the starting element (`outerStart` of the unit's offset, the unit's own element at depth 0); computed only when a hook is present.
   - `src/editor/pageUnitsQuote.ts`: the hook computes `blockLeft` from that element's parent.
   - `src/editor/pageSpacers.ts`: covers placed by the spacer's kind; key includes `blockLeft`.
   - **Card vs code (Decision 9):** the bar entry type gains `blockLeft?: number` in `src/editor/pagePlanner.ts` (`BlockBox.bar`) and `src/editor/pagination.ts` (`Boundary.bar`); both paths were unowned and added to T625 with `files add`. The plan's Interfaces name `bar?: { left: number; width: number }[]`; the field is optional and additive. One number cannot serve both spacer kinds for the same unit (a paragraph with an indent can break inside itself or before itself), which is why a second value is carried.
2. `src/editor/pageUnits.test.ts` and `src/editor/pageUnitsQuote.test.ts` are now registered on T625 (`files add`). Edited by this task: `pageUnits.test.ts` (the hook test and the `quoteSwitch.bar` switch in `beforeEach`/`afterEach`, by wk-RP-5), `pageUnitsQuote.test.ts` (the bar test; in this repair it gives the hook a starting element and expects `blockLeft`), `pageSpacers.test.ts` (key expectation updated; new test: block spacer by `blockLeft`, inline by `left`).

Tests: `tests/rp-quotes.spec.ts` record-only (g) replaced by two asserting cases, each with 3 covers and `bad == []` from `barOverSpacer`:
- (g) quote of an intro paragraph then 12 one-line bullet items, scanned (10 to 50 empty lines) until `blockquote > .page-spacer[data-nested]` has the `UL` as next sibling;
- (i) quote of six 20-word paragraphs with `indentLeft: "0.5in"` (margin-left 48 px checked), scanned until a block break between two of them.

Fail-first (new cases on the tree before this repair, slot 2, `v6/RP-6-logs/repair-failfirst.log`): `2 failed`, both at `Error: rows where the bar shows over the spacer`, `Expected [] / Received` 226 rows for (g) (layouts were found, so the scan is not what failed).
Checks after the repair:
- TSC `npx tsc -b`: no output.
- UNIT/PAGEUNIT/BUDGET/GUARDS (pagination, staticPagination, pageBreakKeys, footnoteLayout, pageSpacers, pageUnits, pageUnitsList, pageUnitsQuote, pageUnitsCode, layoutPrimitives, nativeControls, testEvidence, productName): 13 files, 122 passed.
- E2E `tests/rp-quotes.spec.ts tests/rp-lists.spec.ts tests/rp-units.spec.ts tests/rp-code.spec.ts`, slot 2: `44 passed (2.6m)`, 0 failed, 0 skipped, (g) and (i) included (`v6/RP-6-logs/repair-final.log`).
Mac-only check (added): a quote holding a paragraph then a bulleted list, broken just before the list, and an indented quote paragraph after a break: the bar stops with the text, nothing of it in the gap; at zoom 100 % and another zoom (the parent's padding is read from computed style in CSS px, the rects in drawn px).
Document lines (replacing the architecture line): "`pageSpacers.ts`: a spacer inside a block quote carries `div.page-bar-cover` bands (sheet, desk, sheet) over the quote bar's column; `collectQuote` measures two offsets per unit (from the unit's edge for a break inside a paragraph, from the content box the spacer sits in for a break before a block), carried in `Boundary.bar`. `api.descend` accepts a per-unit hook that is given the unit's element and the element a block spacer would precede."
