# RP-4 notes (T623, wk-RP-3)
CLAIMED, not VERIFIED. Chromium only; not seen in the Mac app's WebKit.

## What changed
A long list item now continues on the next page, a break may fall between the blocks of one item, and a nested list breaks between its own items.

- `src/editor/pageUnitsList.ts`: `listSwitch.inside = true` (card step 4). `collectList` now descends into a `listItem` as well when `inside` and `items` are both on, so an item is no unit of its own: each block of it is (a paragraph, with line boxes, so the usual two-line rule applies; a heading, code block or quote as one unit; a nested `bulletList`/`orderedList` recurses through the same collector). Positions follow D1: the first block of an item starts where the item starts (and the first item of a list where the list starts), so a break before an item or before its first block is a `div.page-spacer` in the `ul`/`ol` and a break before a LATER block of an item is a `div` inside the `li` before that block; a break inside a paragraph is the usual `span.page-spacer[data-inline]`. The bullet always stays with the first part.
- `src/editor/pageUnits.ts` (not named on the card; path added to the task with `files add`): the spacers inside a paragraph are now assigned to the nearest ancestor that is a unit (before: the top-level ancestor of the spacer, which for a paragraph in a list item is the list, so its height was never taken back out of the paragraph and the units after it were placed wrong). For a top-level paragraph nothing changes. This is the one change in a file the card did not list; without it case (a) cannot hold.
- Tests: `tests/rp-lists.spec.ts` (RP-4 cases added, see below; two RP-3 cases adjusted, see "Tests I owned and changed"), `src/editor/pageUnitsList.test.ts` (5 more tests), `src/editor/pageUnits.test.ts` (its `beforeEach`/`afterEach` also turn `listSwitch.inside` off/on).

## Tests I owned and changed (Decision 7)
- RP-3's (e) SAME-DOC used items of two paragraphs; with `inside` on the break may now fall between the two paragraphs of one item, which that test's helper (`aroundFirstBreak`: text of the `li` above and below) does not handle. (e) now uses single-paragraph items, and the between-paragraphs case is covered by RP-4's own (c) with the same SAME-DOC steps.
- RP-3's (f) (Right Arrow across the break) read the caret right after the key; it failed 2 of 6 runs with RP-4's code (caret still at the old place: `Expected: 901 Received: 897`). The editor learns of a native caret move on `selectionchange`, which is asynchronous, so the check now polls (`expect.poll`). Ten repeats of (f) alone then all passed (`v6/RP-3-logs/rp4-f8.log`). I read the earlier failures as a race in the test, not in the page: a new test (l) shows no spacer is added, removed or redrawn in the 2 s after the pages settle (4 of 4 repeats), so nothing was redrawing under the caret.

## Fail-first
- Spec cases (a), (b), (c) and the shots case on the RP-3 tree (switch off): `Error: an item split by a line break inside it`, `Error: a break between nested items`, `Error: a break between the two paragraphs of one item`, `Error: long-item`; `4 failed | 3 passed` ((d), (g), (f) pass on the RP-3 tree by design: they guard against a regression) (`v6/RP-3-logs/rp4-failfirst.log`).
- `pageUnitsList.test.ts` "inside" cases before the change: `Tests 3 failed | 7 passed`. The test for the inline-spacer fix fails with the old "top-level ancestor" lookup (`1 failed | 10 passed`, restored).

## Checks (final tree, one slot run, workers=1, load average about 4 at the end: `v6/RP-3-logs/rp4-final2.log`, `.json`)
- TSC `npx tsc -b`: no output.
- PAGEUNIT + the new unit files + BUDGET + GUARDS (`npm test -- ...`, 12 files): 108 tests passed.
- E2E: 47 passed, 0 failed, 0 skipped: `tests/rp-lists.spec.ts` 19 (RP-3's 12 incl. the shots test and the new (l), RP-4's 7), `tests/rp-units.spec.ts` 2, PAGESPEC 20 (equal to RP-1's baseline), `tests/performance.spec.ts` 6 (page view 90-page: start median 13.1 / p95 18.4 ms, middle 13.9 / 16.5; budget 25 / 50). Case (h) (240 lists of 8, 200 keystrokes): start 17.4 / 20.5, middle 19.2 / 21.4. (h) is load-sensitive (see RP-3's note for the runs under load).
- Card cases: (a) one item of 15 lines (150 words) at a page end: an inline spacer inside the item's `p`, the item is still one `li` (3 items), at least two lines above and two below the break, found by scanning 16 to 34 empty lines before the list; (b) item "Outer item" with a nested list of 20: a `div.page-spacer[data-nested]` as a child of the nested `ul`, none in the outer list, 20 nested and 2 outer items; (c) items of two paragraphs: a break between the paragraphs of one item (`li > .page-spacer` with `P` on both sides); (d) alternate empty items: `pageStartsOk` for 10 positions and at least one break right before an empty item; (g) one-line items and items of two to three lines (a split needs four): 0 inline breaks over 8 positions each, `pageStartsOk` held; (e) SAME-DOC (a) to (e) for (a), (b), (c) (typed character really changed the document); (f) `pageStartsOk` worst 0 at toolbar 100 (paper zoom 1), 125 (1.13971) and 150 (1.1299), and a re-measure (type and delete) leaves the breaks identical. (The fit zoom is 1.14 here, not the card's 1.1495: pane width.)
- `git diff --stat` for `staticPagination.ts`, `PagedSheet.tsx`, `Writer.tsx`: empty.

## Card vs code (Decision 9)
1. Card lists three files; the fix to which unit an inline spacer belongs to is in `pageUnits.ts` (see above). Path added to T623 and approved by the board. Coordinator: RP-14 holds `pageUnits.ts` after RP-3; it should re-read the file.
2. Card step 3 names `pageUnitsList.test.ts` "items holding two paragraphs and a nested list": done in the existing fake-DOM test file (the fake `view` has no layout), plus the browser cases.
3. D3 reads a nested spacer's gaps in `measureUnits` (RP-3). For a break inside an item the same code applies; no new margin rule was needed (the paragraphs in items have margin 0).

## Screenshots (light and dark)
`node_modules/.cache/personal-word-beta/v6/RP-4-shots/`: `rp4-long-item-light.png`, `rp4-long-item-dark.png` (a 15-line item cut by the page: its text continues unbulleted on page 2, then "Last one" with its bullet), `rp4-nested-light.png`, `rp4-nested-dark.png` (the nested list "Item 7" to "Item 16" on page 1, "Item 17" to "Item 20" on page 2, then the next outer bullet). RP-3's four pictures were re-made in the same run into `RP-3-shots/`.

## Mac-only check (for the hand-test sheet)
- A list item longer than the space left continues on the next page; its bullet stays with the first part; at least two lines stay and two go; the text on the next page has no bullet.
- A nested list that reaches the page bottom continues on the next page between its own items; the outer bullet stays on the first page.
- An item of two paragraphs may break between them; an empty item at a page end is not lost; one-line items move whole.
- Arrow keys, click in the gap, typing, undo, copy over the break behave as with page view off.
- CLAIMED in Chromium only; not seen in the Mac app's WebKit (rects under zoom are read in other units there: check zoom other than 100 %).

## Document lines
- `docs/limitations.md` (FIN): drop "a list item never splits". Add "In page view a list item continues on the next page like a paragraph (two lines stay, two go); a nested list breaks between its items. Read and Bibliography keep a list whole."
- `docs/architecture.md` (FIN): "`pageUnitsList.ts`: with `listSwitch.items` a list item is a unit; with `listSwitch.inside` each block of an item is, and nested lists recurse. `measureUnits` assigns a paragraph's inline spacers to the nearest unit element."
- Chicago output lines: none.
