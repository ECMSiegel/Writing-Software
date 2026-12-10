# RP-5 notes (T624, wk-RP-5)
CLAIMED, not VERIFIED. Chromium only; not seen in the Mac app's WebKit.

## What changed
A block quote that reaches a page bottom now continues on the next page: the break falls between two paragraphs of the quote (a `div.page-spacer[data-nested]` inside the `blockquote`) or inside a long paragraph (the usual in-paragraph spacer). Nothing is added to the document.
- `src/editor/pageUnitsQuote.ts`: `collectQuote` descends into the quote's children when `quoteSwitch.split` is on; `quoteSwitch.split = true`. Each child is a unit (a paragraph with lines, a list through its own collector). The first child starts at the quote's position (the existing `outerStart` rule), so when it does not fit the whole quote moves to the next page, as before. No change to `pageUnits.ts` / `pagination.ts` was needed: RP-3's nested-spacer measuring (D3) already covers a spacer inside a `blockquote`.
- `src/editor/pageUnits.test.ts` (RP-2's file; added to the task with `files add`, Decision 7): `beforeEach` sets `quoteSwitch.split = false`, `afterEach` puts it back to true, like the list switches.
- New: `tests/rp-quotes.spec.ts` (7 cases), `src/editor/pageUnitsQuote.test.ts` (3 tests).

## Card vs code
- Card (g) "the quote still moves whole when `quoteSwitch.split` is false (unit test)": done in `pageUnitsQuote.test.ts` (collector returns false) and by `pageUnits.test.ts`'s existing quote cases with the switch off.
- The spec finds a layout by scanning 14 to 42 empty lines before the quote (as RP-3's (j)); it does not rely on one fixed fill height.
- Card (f) Backspace: compared with `docJson` of the same operation with page view off; passes.

## Fail-first
- `pageUnitsQuote.test.ts` against the stub collector: `Tests 2 failed | 1 passed` (descends when the switch is on; descends from the given depth).
- `tests/rp-quotes.spec.ts` on the untouched tree (build made before the collector edit, switch false): `7 failed`, each `expect(n).not.toBeNull() Received: null` (no break found inside any quote) (`v6/RP-5-logs/failfirst.log`).

## Checks (final tree)
- TSC `npx tsc -b`: no output.
- UNIT/PAGEUNIT/BUDGET/GUARDS (`npm test`, 8 files: pageUnitsQuote, pageUnits, pageUnitsList, pageSpacers, layoutPrimitives, nativeControls, testEvidence, productName): 63 passed. PAGEUNIT existing + new (pagination, staticPagination, pageBreakKeys, footnoteLayout, pageSpacers, pageUnits*): 74 passed.
- E2E one slot run, workers 1, `v6/RP-5-logs/final.log`: `tests/rp-quotes.spec.ts` 7/7, `tests/rp-lists.spec.ts` all, `tests/rp-units.spec.ts` 2/2, PAGESPEC (pages, pages-gap, pages-zoom, fb-paged-read, hs8-page-numbers) all, `tests/performance.spec.ts` 5 of 6: 53 passed, 1 failed (page view 90-page: p95 93.9 ms at load average 15 to 19). Re-run alone at load 5.6: 6 passed (`v6/RP-5-logs/perf.log`). No skips.
- pageStartsOk at toolbar zoom 100, 50, 75, 125, 150 for a split quote: worst <= 1 px (case (d) asserts it); a second measure (type and delete) leaves the drawn breaks identical.
- (c) a quote inside a list item (break between its paragraphs, `blockquote > .page-spacer`) and a list inside a quote (`ul > .page-spacer` inside the quote) both split with pageStartsOk held. (e) SAME-DOC (a) to (e), as `sameDoc()` in `tests/rp-lists.spec.ts`: doc equal with page view off and no spacer; typing script saved entries equal, with a check that the keystroke landed (the document differs from the original while the x is in); selection across the break copies no spacer and the same text; Cut and Delete of that selection each change the document and Cmd+Z restores it; a character typed just above the break and undone leaves the document equal and the spacer count unchanged (repair, see below).

## Screenshots (light and dark)
`node_modules/.cache/personal-word-beta/v6/RP-5-shots/`: `rp5-quote-light.png`, `rp5-quote-dark.png` (Q1 to Q3 on page 1, Q4 at the top of page 2). The quote bar still crosses the gap in both (it is drawn on the blockquote's border): that is RP-6's job.

## Mac-only check (for the hand-test sheet)
- A quote of several paragraphs at a page bottom continues on the next page between paragraphs; one long quote paragraph is cut between lines (two stay, two go). The quote bar still runs through the grey gap until RP-6.
- A quote inside a bullet item, and a bullet list inside a quote, also continue.
- Arrow keys, click in the gap, Backspace at the start of the paragraph after the break, typing, undo, copy over the break behave as with page view off.
- CLAIMED in Chromium only; check zoom other than 100 % in WebKit.

## Document lines
- `docs/limitations.md` (FIN): drop any line saying a block quote is never split across a page in page view; add "A block quote continues on the next page like a paragraph. The quote bar crosses the page gap until RP-6 lands." (edit this line once RP-6 is approved).
- `docs/architecture.md` (FIN): "`pageUnitsQuote.ts`: with `quoteSwitch.split` each child of a block quote is a unit; the break is a nested spacer inside the `blockquote`."
- Chicago output lines: none.

## Repair (opus-repair-b3, after rev-e1-b3's rejection) -- CLAIMED
Test only; no product file changed. `tests/rp-quotes.spec.ts` case (e):
1. SAME-DOC (d) second half added: the selection across the break is now Cut and, separately, Deleted; each changes `docJson` and Cmd+Z gives back the original (a loop over `ControlOrMeta+x` and `Delete`, as `sameDoc()` does).
2. SAME-DOC (e) added: a "q" typed just above the break (the same `from` position), Cmd+Z: `docJson` equals the original and `spacerCount` equals the count before the keystroke, which equals the count before the test.
3. The vacuous `expect(JSON.stringify(on)).toContain("x")` is gone; inside the typing script, while the x is in, `docJson` must differ from the original (cannot pass if the keystroke did not land).
Check: `tests/rp-quotes.spec.ts` re-run in slot 1: `7 passed (1.4m)`, log `node_modules/.cache/personal-word-beta/v6/RP-5-logs/repair.log`. Not shown failing first: the new lines are guards on behaviour that already holds (the rejection asked for coverage, not a fix).
